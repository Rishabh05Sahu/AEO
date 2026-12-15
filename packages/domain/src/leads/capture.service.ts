import { forbidden, notFound, validationFailed } from "@statwide/core";
import { withTenant, withTrackingKey, type Tx } from "@statwide/db";
import { enqueueJob, type JobQueue } from "@statwide/jobs";
import { queueCapiEvent } from "../meta/capi.job";
import { notifyMembers } from "../notifications/notification.service";
import { identityHash, normalizeEmail } from "../revenue/identity";
import { attributeJob, SESSION_GAP_MS } from "../revenue/revenue.schema";
import { parseInput } from "../shared/parse-input";
import { followUpJob } from "./follow-up";
import { nextLeadOwner } from "./routing";
import { whatsappLeadAlertJob } from "../whatsapp/alert.job";
import { whatsappFollowUpJob } from "../whatsapp/follow-up.job";
import { DUPLICATE_WINDOW_MS, notifySalesJob, pushCrmJob, submitLeadSchema, type AiTouch } from "./leads.schema";
import { pagePath, sanitizeFields } from "./sanitize";

const DAY_MS = 24 * 60 * 60 * 1000;

const allowed = (host: string, hosts: string[]) => {
  const h = host.toLowerCase().replace(/^www\./, "");
  return hosts.some((a) => h === a || h.endsWith(`.${a}`));
};

interface Touch {
  visitorId: string | null;
  sessionId: string | null;
  channel: string;
  aiEngine: string | null;
  aiTouch: AiTouch;
  aiTouchEngine: string | null;
}

/**
 * The visit that submitted the form decides the channel. AI involvement: "direct" when that visit
 * came from an AI assistant, "assisted" when an earlier visit within the site's lookback did.
 */
async function touchFor(
  tx: Tx,
  site: { id: string; organizationId: string; lookbackDays: number },
  anonymousId: string | undefined,
  now: Date,
): Promise<Touch> {
  const none: Touch = {
    visitorId: null,
    sessionId: null,
    channel: "unknown",
    aiEngine: null,
    aiTouch: "none",
    aiTouchEngine: null,
  };
  if (!anonymousId) return none;
  const visitor = await tx.trackedVisitor.findUnique({
    where: { siteId_anonymousId: { siteId: site.id, anonymousId } },
    select: { id: true },
  });
  if (!visitor) return none;
  const sessions = await tx.trackedSession.findMany({
    where: { visitorId: visitor.id, startedAt: { gte: new Date(now.getTime() - site.lookbackDays * DAY_MS) } },
    orderBy: { lastEventAt: "desc" },
    select: { id: true, channel: true, aiEngine: true, lastEventAt: true },
  });
  const latest = sessions[0];
  const current = latest && now.getTime() - latest.lastEventAt.getTime() <= SESSION_GAP_MS ? latest : undefined;
  const earlierAi = sessions.find((s) => s.channel === "ai" && s.id !== current?.id);
  const aiTouch: AiTouch = current?.channel === "ai" ? "direct" : earlierAi ? "assisted" : "none";
  return {
    visitorId: visitor.id,
    sessionId: current?.id ?? null,
    channel: current?.channel ?? "unknown",
    aiEngine: current?.aiEngine ?? null,
    aiTouch,
    aiTouchEngine: aiTouch === "direct" ? (current?.aiEngine ?? null) : (earlierAi?.aiEngine ?? null),
  };
}

function alertTitle(touch: Touch): string {
  if (touch.aiTouch === "direct") return `New lead from ${touch.aiTouchEngine ?? "an AI assistant"}`;
  if (touch.aiTouch === "assisted") return `New lead, AI-assisted (${touch.aiTouchEngine ?? "AI assistant"})`;
  return "New website lead";
}

/**
 * LEAD-01: stores one form submission sent by the tracking script. The site key only works for
 * pages on the site's allowed hosts (and a matching Origin). Honeypot hits are dropped silently.
 * A repeat of the same email within 10 minutes updates the first lead instead of alerting again.
 */
export async function recordLead(
  raw: unknown,
  meta: { origin: string | null; queue?: JobQueue; now?: Date },
): Promise<{ status: "created" | "updated" | "dropped"; leadId?: string }> {
  const input = parseInput(submitLeadSchema, raw);
  if (input.hp) return { status: "dropped" };
  const email = normalizeEmail(input.email);
  if (!email) throw validationFailed("A valid email address is required");
  const now = meta.now ?? new Date();

  const site = await withTrackingKey(input.k, (tx) =>
    tx.trackingSite.findFirst({
      where: { publicKey: input.k },
      select: {
        id: true,
        organizationId: true,
        brandId: true,
        allowedHosts: true,
        identitySalt: true,
        lookbackDays: true,
        followUpEnabled: true,
        followUpWhatsappTemplate: true,
        routingEnabled: true,
        routingUserIds: true,
      },
    }),
  );
  if (!site) throw notFound("Tracking site");
  const originHost = meta.origin ? URL.parse(meta.origin)?.hostname : undefined;
  if (
    !allowed(new URL(input.u).hostname, site.allowedHosts) ||
    (meta.origin && (!originHost || !allowed(originHost, site.allowedHosts)))
  ) {
    throw forbidden("This page is not on the site's allowed hosts");
  }
  const hash = identityHash(site.identitySalt, email)!;
  const details = {
    email,
    name: input.name || null,
    phone: input.phone || null,
    whatsappOptIn: input.wa === true && Boolean(input.phone),
    company: input.company || null,
    message: input.message || null,
    fields: sanitizeFields(input.fields),
    formName: input.f || null,
    pageUrl: input.u,
  };

  const result = await withTenant(site.organizationId, async (tx) => {
    const touch = await touchFor(tx, site, input.a, now);
    let knownContact = false;
    if (touch.visitorId) {
      // Same effect as agp.identify(): lets revenue attribution join this person to CRM deals.
      await tx.trackedVisitor.update({
        where: { id: touch.visitorId },
        data: { identityHash: hash, identifiedAt: now },
      });
      knownContact = (await tx.revenueContact.count({ where: { brandId: site.brandId, identityHash: hash } })) > 0;
    }
    const duplicate = await tx.lead.findFirst({
      where: { siteId: site.id, identityHash: hash, createdAt: { gte: new Date(now.getTime() - DUPLICATE_WINDOW_MS) } },
      orderBy: { createdAt: "desc" },
      select: { id: true, fields: true },
    });
    if (duplicate) {
      // A repeat adds to the first submission; it never blanks out what was already sent.
      const given = Object.fromEntries(Object.entries(details).filter(([, v]) => v !== null));
      await tx.lead.update({
        where: { id: duplicate.id },
        data: { ...given, fields: { ...(duplicate.fields as Record<string, string>), ...details.fields } },
      });
      return {
        status: "updated" as const,
        leadId: duplicate.id,
        knownContact,
        push: false,
        capi: false,
        whatsapp: false,
      };
    }
    const capi = await tx.adPlatformConnection.count({
      where: { brandId: site.brandId, platform: "meta", capiEnabled: true, secret: { not: null } },
    });
    const push = await tx.crmConnection.count({
      where: { brandId: site.brandId, provider: "hubspot", pushLeads: true, secret: { not: null } },
    });
    const lead = await tx.lead.create({
      data: {
        organizationId: site.organizationId,
        brandId: site.brandId,
        siteId: site.id,
        ...details,
        ...touch,
        identityHash: hash,
        assignedUserId: await nextLeadOwner(tx, site),
        crmStatus: push > 0 ? "pending" : null,
        metaEventStatus: capi > 0 ? "pending" : null,
        createdAt: now,
      },
      select: { id: true, crmStatus: true, metaEventStatus: true },
    });
    // A lead left in the website assistant names its conversation; link them for the team.
    const conversationId = details.fields.assistant_conversation;
    if (conversationId && /^[0-9a-f-]{36}$/i.test(conversationId)) {
      await tx.assistantConversation.updateMany({
        where: { id: conversationId, siteId: site.id },
        data: { leadId: lead.id },
      });
    }
    // No contact details in the in-app alert: every member gets alerts, not only those who may
    // see revenue data. The sales email (members with revenue access) carries them.
    await notifyMembers(
      tx,
      site.organizationId,
      {
        kind: "lead.captured",
        title: alertTitle(touch),
        body: `Form ${details.formName ? `“${details.formName}” ` : ""}on ${pagePath(input.u)}. Open Leads for the details.`,
        link: `brands/${site.brandId}/revenue/leads`,
        sourceId: lead.id,
      },
      { brandId: site.brandId },
    );
    return {
      status: "created" as const,
      leadId: lead.id,
      knownContact,
      push: lead.crmStatus === "pending",
      capi: lead.metaEventStatus === "pending",
      whatsapp: (await tx.whatsappConnection.count({ where: { organizationId: site.organizationId } })) > 0,
    };
  });

  if (meta.queue) {
    if (result.status === "created") {
      await enqueueJob(
        meta.queue,
        notifySalesJob,
        { leadId: result.leadId },
        {
          organizationId: site.organizationId,
          idempotencyKey: `lead:${result.leadId}`,
        },
      );
      if (result.whatsapp) {
        await enqueueJob(
          meta.queue,
          whatsappLeadAlertJob,
          { leadId: result.leadId },
          { organizationId: site.organizationId, idempotencyKey: `lead-whatsapp:${result.leadId}` },
        );
      }
      if (details.whatsappOptIn && site.followUpWhatsappTemplate) {
        await enqueueJob(
          meta.queue,
          whatsappFollowUpJob,
          { leadId: result.leadId },
          { organizationId: site.organizationId, idempotencyKey: `lead-wa-follow-up:${result.leadId}` },
        );
      }
      if (site.followUpEnabled) {
        await enqueueJob(
          meta.queue,
          followUpJob,
          { leadId: result.leadId },
          { organizationId: site.organizationId, idempotencyKey: `lead-follow-up:${result.leadId}` },
        );
      }
    }
    await queueCapiEvent(
      meta.queue,
      { organizationId: site.organizationId, brandId: site.brandId, leadId: result.leadId, event: "Lead" },
      result.capi,
    );
    if (result.push) {
      await enqueueJob(
        meta.queue,
        pushCrmJob,
        { leadId: result.leadId },
        { organizationId: site.organizationId, idempotencyKey: `lead-crm:${result.leadId}` },
      );
    }
    if (result.knownContact) {
      const bucket = Math.floor(now.getTime() / (10 * 60_000));
      await enqueueJob(
        meta.queue,
        attributeJob,
        { brandId: site.brandId },
        { organizationId: site.organizationId, idempotencyKey: `${site.brandId}:identify:${bucket}` },
      );
    }
  }
  return { status: result.status, leadId: result.leadId };
}
