import { createLogger } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { registerJob } from "@acknowleg/jobs";
import { roleHasPermission } from "@acknowleg/tenancy";
import { leadAlertEmail, sendEmail } from "../email";
import { shouldNotify } from "../notifications/alert-preferences";
import { notifySalesJob } from "./leads.schema";
import { pagePath } from "./sanitize";

const log = createLogger("leads");

function headline(lead: { aiTouch: string; aiTouchEngine: string | null }): string {
  if (lead.aiTouch === "direct") return `New lead from ${lead.aiTouchEngine ?? "an AI assistant"}`;
  if (lead.aiTouch === "assisted") return `New AI-assisted lead (${lead.aiTouchEngine ?? "AI assistant"})`;
  return "New website lead";
}

/**
 * LEAD-03 sales alert: emails the lead's details to members who may see revenue data and have
 * lead alerts on for this brand. Email failures are retried by the job; an unconfigured mailer
 * in development only logs.
 */
export const notifySalesRegistration = registerJob(notifySalesJob, async ({ organizationId, input }) => {
  const loaded = await withTenant(organizationId, async (tx) => {
    const lead = await tx.lead.findFirst({
      where: { id: input.leadId, organizationId },
      include: { brand: { select: { name: true } } },
    });
    if (!lead || lead.status === "spam") return null;
    const [members, preferences] = await Promise.all([
      tx.membership.findMany({
        where: { organizationId },
        select: { role: true, user: { select: { id: true, email: true } } },
      }),
      tx.notificationPreference.findMany({
        where: { organizationId },
        select: { userId: true, disabledKinds: true, mutedBrandIds: true },
      }),
    ]);
    const prefs = new Map(preferences.map((p) => [p.userId, p]));
    const recipients = members
      .filter((m) => roleHasPermission(m.role, "revenue:read"))
      .filter((m) => shouldNotify(prefs.get(m.user.id), "lead.captured", lead.brandId))
      .map((m) => m.user.email);
    const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { slug: true } });
    return { lead, recipients, slug: org.slug };
  });
  if (!loaded) return { sent: 0, reason: "lead missing or spam" };
  if (loaded.recipients.length === 0) return { sent: 0, reason: "no recipients" };
  const { lead, recipients, slug } = loaded;
  const appUrl = (process.env.APP_URL ?? "").replace(/\/$/, "");
  const source =
    lead.aiTouch === "none"
      ? `${lead.channel} visit (no AI assistant seen)`
      : `${lead.aiTouch === "direct" ? "this visit" : "an earlier visit"} came from ${lead.aiTouchEngine ?? "an AI assistant"}`;
  let sent = 0;
  for (const to of recipients) {
    const result = await sendEmail(
      leadAlertEmail(to, {
        brandName: lead.brand.name,
        headline: headline(lead),
        lead,
        source,
        page: pagePath(lead.pageUrl),
        url: `${appUrl}/o/${slug}/brands/${lead.brandId}/revenue/leads`,
      }),
    );
    if (result.delivered) sent++;
  }
  log.info({ leadId: lead.id, recipients: recipients.length, sent }, "lead alert emails");
  return { sent, recipients: recipients.length };
});
