import { createLogger } from "@acknowleg/core";
import { withMetaPage, withTenant } from "@acknowleg/db";
import { enqueueJob, NonRetryableJobError, registerJob, type JobQueue } from "@acknowleg/jobs";
import { z } from "zod";
import { cmsHttp } from "../content/cms/default-http";
import { notifySalesJob, pushCrmJob } from "../leads/leads.schema";
import { sanitizeFields } from "../leads/sanitize";
import { notifyMembers } from "../notifications/notification.service";
import { identityHash, normalizeEmail } from "../revenue/identity";
import { getWorkerQueue } from "../shared/worker-queue";
import { MetaError } from "./graph";
import { leadgenFields, verifyMetaSignature } from "./mapping";
import { metaFetchLeadJob } from "./meta.schema";
import { metaAppConfig } from "./oauth";
import { metaPageGraphFor } from "./token-store";

const log = createLogger("meta");

const webhookSchema = z.object({
  object: z.string(),
  entry: z
    .array(
      z.object({
        id: z.string(),
        changes: z
          .array(
            z.object({
              field: z.string(),
              value: z.object({ leadgen_id: z.string().optional(), page_id: z.string().optional() }).passthrough(),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});

/**
 * META-05 webhook: verifies Meta's signature over the raw body, then for each leadgen change finds
 * the one connection that subscribed the page (webhook context sees nothing else) and queues a
 * fetch in that organization. Unknown pages are ignored.
 */
export async function handleMetaWebhook(rawBody: string, signature: string | null, queue: JobQueue) {
  const app = metaAppConfig();
  if (!app) return { status: "not configured" as const };
  if (!verifyMetaSignature(rawBody, signature, app.appSecret)) return { status: "bad signature" as const };
  let parsed;
  try {
    parsed = webhookSchema.parse(JSON.parse(rawBody));
  } catch {
    return { status: "ignored" as const, queued: 0 };
  }
  let queued = 0;
  for (const entry of parsed.entry) {
    for (const change of entry.changes) {
      const pageId = change.value.page_id ?? entry.id;
      const leadgenId = change.value.leadgen_id;
      if (change.field !== "leadgen" || !leadgenId || !/^\d{1,30}$/.test(pageId) || !/^\d{1,30}$/.test(leadgenId))
        continue;
      const connection = await withMetaPage(pageId, (tx) =>
        tx.adPlatformConnection.findFirst({
          where: { platform: "meta", leadPageId: pageId },
          select: { id: true, organizationId: true },
        }),
      );
      if (!connection) continue;
      await enqueueJob(
        queue,
        metaFetchLeadJob,
        { connectionId: connection.id, leadgenId },
        {
          organizationId: connection.organizationId,
          idempotencyKey: `leadgen:${leadgenId}`,
        },
      );
      queued++;
    }
  }
  return { status: "ok" as const, queued };
}

const leadSchema = z.object({
  id: z.string(),
  created_time: z.string(),
  form_id: z.string().optional(),
  ad_id: z.string().optional(),
  campaign_name: z.string().optional(),
  field_data: z.array(z.object({ name: z.string(), values: z.array(z.string()) })).default([]),
});

/** Reads one Lead Ads submission with the page token and stores it as a paid-channel lead. */
export const metaFetchLeadRegistration = registerJob(metaFetchLeadJob, async ({ organizationId, input }) => {
  const connection = await withTenant(organizationId, (tx) =>
    tx.adPlatformConnection.findFirst({
      where: { id: input.connectionId },
      select: { id: true, brandId: true, leadPageId: true, leadPageName: true },
    }),
  );
  if (!connection?.leadPageId) return { status: "page no longer connected" };
  let lead;
  try {
    const graph = await metaPageGraphFor(organizationId, connection.id, cmsHttp());
    lead = await graph.get(
      `/${input.leadgenId}?fields=id,created_time,form_id,ad_id,campaign_name,field_data`,
      leadSchema,
    );
  } catch (error) {
    if (error instanceof MetaError && !error.retryable) throw new NonRetryableJobError(error.message);
    throw error;
  }
  const fields = leadgenFields(lead.field_data);
  const email = fields.email ? normalizeEmail(fields.email) : null;
  if (!email) return { status: "no email on the lead form" };

  const created = await withTenant(organizationId, async (tx) => {
    const site = await tx.trackingSite.findFirst({ where: { brandId: connection.brandId } });
    if (!site) return null;
    if (await tx.lead.findFirst({ where: { siteId: site.id, externalId: lead.id }, select: { id: true } })) return null;
    const push = await tx.crmConnection.count({
      where: { brandId: connection.brandId, provider: "hubspot", pushLeads: true, secret: { not: null } },
    });
    const row = await tx.lead.create({
      data: {
        organizationId,
        brandId: connection.brandId,
        siteId: site.id,
        email,
        name: fields.name,
        phone: fields.phone,
        company: fields.company,
        fields: sanitizeFields({
          ...fields.extra,
          ...(lead.campaign_name ? { meta_campaign: lead.campaign_name } : {}),
        }),
        formName: `Meta lead ad${lead.form_id ? ` (form ${lead.form_id})` : ""}`,
        pageUrl: `https://www.facebook.com/${connection.leadPageId}`,
        channel: "paid",
        aiTouch: "none",
        identityHash: identityHash(site.identitySalt, email)!,
        externalId: lead.id,
        crmStatus: push > 0 ? "pending" : null,
        createdAt: new Date(lead.created_time),
      },
      select: { id: true, crmStatus: true },
    });
    await notifyMembers(
      tx,
      organizationId,
      {
        kind: "lead.captured",
        title: "New lead from a Meta lead ad",
        body: `From ${connection.leadPageName ?? "your Facebook page"}${lead.campaign_name ? ` (campaign “${lead.campaign_name}”)` : ""}. Open Leads for the details.`,
        link: `brands/${connection.brandId}/revenue/leads`,
        sourceId: row.id,
      },
      { brandId: connection.brandId },
    );
    return row;
  });
  if (!created) return { status: "duplicate or no tracking site" };
  const queue = getWorkerQueue();
  await enqueueJob(
    queue,
    notifySalesJob,
    { leadId: created.id },
    { organizationId, idempotencyKey: `lead:${created.id}` },
  );
  if (created.crmStatus === "pending")
    await enqueueJob(
      queue,
      pushCrmJob,
      { leadId: created.id },
      { organizationId, idempotencyKey: `lead-crm:${created.id}` },
    );
  log.info({ leadId: created.id }, "meta lead ad stored");
  return { status: "stored", leadId: created.id };
});
