import { createLogger, isUuid, notFound } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { defineJob, registerJob } from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { leadFollowUpEmail, sendEmail } from "../email";
import { parseInput } from "../shared/parse-input";
import { pagePath } from "./sanitize";

const log = createLogger("leads");
const DAY_MS = 24 * 60 * 60 * 1000;

/** Anti-abuse: one automatic email per address and site in this window. */
export const FOLLOW_UP_REPEAT_DAYS = 30;
/** Anti-abuse: at most this many automatic emails per site in 24 hours. */
export const FOLLOW_UP_DAILY_CAP = 200;

/**
 * C2.2: only a plain first name reaches the email (letters, apostrophes and hyphens, at most 30
 * characters); anything else, such as a link typed into the name field, is left out.
 */
export function followUpFirstName(name: string | null): string | null {
  const first = name?.trim().split(/\s+/)[0] ?? "";
  return /^\p{L}[\p{L}'-]{0,29}$/u.test(first) ? first : null;
}

export const followUpSettingsSchema = z
  .object({
    enabled: z.boolean(),
    subject: z.string().trim().max(150).optional(),
    body: z.string().trim().max(3000).optional(),
    replyTo: z.union([z.literal(""), z.email().max(254)]).optional(),
    // WhatsApp: an approved template with two body variables (first name, brand); "" turns it off.
    whatsappTemplate: z
      .union([
        z.literal(""),
        z
          .string()
          .trim()
          .regex(/^[a-z0-9_]{1,512}$/, "Template names use a-z, 0-9 and _"),
      ])
      .optional(),
    whatsappLanguage: z
      .union([
        z.literal(""),
        z
          .string()
          .trim()
          .regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, "Use a language code like en or en_US"),
      ])
      .optional(),
  })
  .refine((s) => !s.enabled || (s.subject && s.body), {
    message: "Write a subject and a message before turning the follow-up email on",
  });

export async function updateFollowUpSettings(ctx: TenantContext, brandId: string, raw: unknown): Promise<void> {
  assertPermission(ctx, "revenue:manage");
  const input = parseInput(followUpSettingsSchema, raw);
  if (!isUuid(brandId)) throw notFound("Brand");
  await withTenant(ctx.organizationId, async (tx) => {
    const site = await tx.trackingSite.findFirst({
      where: { organizationId: ctx.organizationId, brandId },
      select: { id: true },
    });
    if (!site) throw notFound("Tracking site");
    await tx.trackingSite.update({
      where: { id: site.id },
      data: {
        followUpEnabled: input.enabled,
        followUpSubject: input.subject || null,
        followUpBody: input.body || null,
        followUpReplyTo: input.replyTo || null,
        ...(input.whatsappTemplate !== undefined
          ? {
              followUpWhatsappTemplate: input.whatsappTemplate || null,
              followUpWhatsappLanguage: input.whatsappTemplate ? input.whatsappLanguage || "en" : null,
            }
          : {}),
      },
    });
    await recordAudit(tx, ctx, {
      action: "revenue.follow_up_settings",
      targetType: "tracking_site",
      targetId: site.id,
      metadata: { enabled: input.enabled },
    });
  });
}

export async function getFollowUpSettings(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "revenue:read");
  if (!isUuid(brandId)) throw notFound("Brand");
  return withTenant(ctx.organizationId, async (tx) => {
    const site = await tx.trackingSite.findFirst({
      where: { organizationId: ctx.organizationId, brandId },
      select: {
        id: true,
        followUpEnabled: true,
        followUpSubject: true,
        followUpBody: true,
        followUpReplyTo: true,
        followUpWhatsappTemplate: true,
        followUpWhatsappLanguage: true,
        assistantBookingUrl: true,
      },
    });
    if (!site) return null;
    const sentToday = await tx.lead.count({
      where: { siteId: site.id, followUpSentAt: { gte: new Date(Date.now() - DAY_MS) } },
    });
    return { ...site, sentToday, dailyCap: FOLLOW_UP_DAILY_CAP };
  });
}

export const followUpJob = defineJob({
  name: "leads.follow-up",
  input: z.object({ leadId: z.uuid() }),
  retryLimit: 3,
  retryDelaySeconds: 120,
  timeoutSeconds: 120,
  concurrency: 2,
});

/**
 * Sends the brand's follow-up to one new lead, unless the lead is spam, the email is off, this
 * address already got one in the last 30 days, or the site reached its daily cap.
 */
export const followUpRegistration = registerJob(followUpJob, async ({ organizationId, input }) => {
  const now = new Date();
  const loaded = await withTenant(organizationId, async (tx) => {
    const lead = await tx.lead.findFirst({
      where: { id: input.leadId, organizationId },
      select: {
        id: true,
        email: true,
        name: true,
        status: true,
        identityHash: true,
        pageUrl: true,
        followUpSentAt: true,
        brand: { select: { name: true } },
        site: {
          select: {
            id: true,
            followUpEnabled: true,
            followUpSubject: true,
            followUpBody: true,
            followUpReplyTo: true,
            assistantBookingUrl: true,
          },
        },
      },
    });
    if (!lead) return { skip: "lead missing" } as const;
    const { site } = lead;
    if (lead.status === "spam") return { skip: "spam" } as const;
    if (lead.followUpSentAt) return { skip: "already sent" } as const;
    if (!site.followUpEnabled || !site.followUpSubject || !site.followUpBody) return { skip: "off" } as const;
    const [recent, today] = await Promise.all([
      tx.lead.count({
        where: {
          siteId: site.id,
          identityHash: lead.identityHash,
          followUpSentAt: { gte: new Date(now.getTime() - FOLLOW_UP_REPEAT_DAYS * DAY_MS) },
        },
      }),
      tx.lead.count({ where: { siteId: site.id, followUpSentAt: { gte: new Date(now.getTime() - DAY_MS) } } }),
    ]);
    if (recent > 0) return { skip: "sent to this address recently" } as const;
    if (today >= FOLLOW_UP_DAILY_CAP) return { skip: "daily cap" } as const;
    return { lead, site } as const;
  });
  if ("skip" in loaded) return { sent: false, reason: loaded.skip };
  const { lead, site } = loaded;
  const result = await sendEmail(
    leadFollowUpEmail(lead.email, {
      brandName: lead.brand.name,
      subject: site.followUpSubject!,
      body: site.followUpBody!,
      firstName: followUpFirstName(lead.name),
      site: URL.parse(lead.pageUrl)?.hostname ?? pagePath(lead.pageUrl),
      bookingUrl: site.assistantBookingUrl,
      replyTo: site.followUpReplyTo,
    }),
  );
  if (!result.delivered) return { sent: false, reason: "email not configured" };
  await withTenant(organizationId, (tx) => tx.lead.update({ where: { id: lead.id }, data: { followUpSentAt: now } }));
  log.info({ leadId: lead.id }, "lead follow-up sent");
  return { sent: true };
});
