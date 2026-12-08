import { conflict, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import type { CmsHttp } from "../content/cms/cms-http";
import { cmsHttp } from "../content/cms/default-http";
import { requireConnection } from "./connection.service";
import { MetaGraph } from "./graph";
import { metaAudienceJob } from "./meta.schema";
import { metaGraphFor, sealPageToken } from "./token-store";

const pageSchema = z.object({ id: z.string(), name: z.string().optional(), access_token: z.string().optional() });

const capiSchema = z.object({
  enabled: z.boolean(),
  pixelId: z
    .string()
    .trim()
    .regex(/^\d{5,30}$/, "The pixel (dataset) id is a number from Events Manager")
    .optional()
    .or(z.literal("")),
  testCode: z.string().trim().max(50).optional(),
});

/** META-04: send lead events to a Meta pixel (dataset). Admins with customer-data rights only. */
export async function setConversionsApi(ctx: TenantContext, brandId: string, raw: unknown) {
  assertPermission(ctx, "revenue:manage");
  const input = capiSchema.parse(raw);
  const connection = await requireConnection(ctx, brandId);
  if (input.enabled && !input.pixelId) throw validationFailed("Enter the pixel (dataset) id to send events to");
  if (input.enabled && !connection.scopes.includes("ads_management"))
    throw validationFailed("Reconnect Meta and allow ads management to send conversion events");
  await withTenant(ctx.organizationId, async (tx) => {
    await tx.adPlatformConnection.update({
      where: { id: connection.id },
      data: { capiEnabled: input.enabled, pixelId: input.pixelId || null, capiTestCode: input.testCode || null },
    });
    await recordAudit(tx, ctx, {
      action: input.enabled ? "ads.meta_capi_enabled" : "ads.meta_capi_disabled",
      targetType: "ad_platform_connection",
      targetId: connection.id,
    });
  });
}

/**
 * META-05: subscribes the app to one Facebook page's lead forms (leadgen webhook) and keeps that
 * page's token encrypted to read each lead.
 */
export async function connectLeadPage(ctx: TenantContext, brandId: string, pageId: string, http?: CmsHttp) {
  assertPermission(ctx, "revenue:manage");
  if (!/^\d{1,30}$/.test(pageId)) throw validationFailed("Invalid Facebook page id");
  const connection = await requireConnection(ctx, brandId);
  if (!connection.scopes.includes("leads_retrieval") || !connection.scopes.includes("pages_manage_metadata"))
    throw validationFailed("Reconnect Meta and allow lead access and page management for Lead Ads");
  await withTenant(ctx.organizationId, async (tx) => {
    if (!(await tx.trackingSite.findFirst({ where: { brandId } })))
      throw conflict("Set up tracking on the Revenue tab first: leads are stored per tracked site");
  });
  const graph = await metaGraphFor(ctx.organizationId, connection.id, http);
  const pages = await graph.all("/me/accounts?fields=id,name,access_token&limit=100", pageSchema, 5);
  const page = pages.find((p) => p.id === pageId);
  if (!page?.access_token) throw validationFailed("This Meta user does not manage that page");
  await new MetaGraph(page.access_token, http ?? cmsHttp()).post(
    `/${pageId}/subscribed_apps`,
    { subscribed_fields: ["leadgen"] },
    z.object({ success: z.boolean() }),
  );
  await withTenant(ctx.organizationId, async (tx) => {
    await tx.adPlatformConnection.update({
      where: { id: connection.id },
      data: {
        leadPageId: pageId,
        leadPageName: page.name ?? pageId,
        pageSecret: sealPageToken(ctx.organizationId, page.access_token!),
      },
    });
    await recordAudit(tx, ctx, {
      action: "ads.meta_lead_page_connected",
      targetType: "ad_platform_connection",
      targetId: connection.id,
      metadata: { pageId },
    });
  });
}

/** META-06: (re)builds the AI-sourced-leads custom audience on the linked ad account. */
export async function requestAudienceSync(ctx: TenantContext, brandId: string, queue: JobQueue) {
  assertPermission(ctx, "revenue:manage");
  const connection = await requireConnection(ctx, brandId);
  if (!connection.scopes.includes("ads_management"))
    throw validationFailed("Reconnect Meta and allow ads management to build audiences");
  const linked = await withTenant(ctx.organizationId, (tx) =>
    tx.adAccount.count({ where: { brandId, platform: "meta", source: "api" } }),
  );
  if (linked === 0) throw conflict("Link a Meta ad account first");
  await enqueueJob(
    queue,
    metaAudienceJob,
    { connectionId: connection.id },
    {
      organizationId: ctx.organizationId,
      createdById: ctx.userId,
      idempotencyKey: `${connection.id}:audience:${Math.floor(Date.now() / 60_000)}`,
    },
  );
}
