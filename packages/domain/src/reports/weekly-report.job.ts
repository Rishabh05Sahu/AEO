import { createHash } from "node:crypto";
import { createLogger } from "@statwide/core";
import { withScheduler, withTenant } from "@statwide/db";
import { defineJob, enqueueJob, registerJob, registerSystemJob, type JobQueue } from "@statwide/jobs";
import { resolveTenantById, roleHasPermission } from "@statwide/tenancy";
import { z } from "zod";
import { getConversion } from "../conversion/conversion.service";
import { sendEmail, weeklyReportEmail, type WeeklyBrandSummary } from "../email";
import { shouldNotify } from "../notifications/alert-preferences";
import { notifyMembers } from "../notifications/notification.service";

const log = createLogger("reports");
const KIND = "report.weekly";

/** A16: one weekly report per organization (all its brands), Mondays 03:00 UTC. */
export const weeklyReportJob = defineJob({
  name: "reports.weekly",
  input: z.object({ week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  retryLimit: 2,
  retryDelaySeconds: 300,
  timeoutSeconds: 600,
  concurrency: 2,
});

/** A stable UUID-shaped id per organization and week, so a re-run never notifies twice. */
export function weeklySourceId(organizationId: string, week: string): string {
  const h = createHash("sha256").update(`weekly-report:${organizationId}:${week}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function money(m: Record<string, bigint>): string {
  const parts = Object.entries(m).map(
    ([currency, micros]) =>
      `${currency} ${(Number(micros / 10_000n) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  );
  return parts.length ? parts.join(" + ") : "none";
}

/**
 * Builds the organization's summary as its owner (the oldest owner membership) so every brand is
 * readable, emails members who may see revenue and keep weekly reports on, and raises one in-app
 * alert (which also reaches webhooks and Slack) that carries no revenue figures.
 */
export const weeklyReportRegistration = registerJob(weeklyReportJob, async ({ organizationId, input }) => {
  const loaded = await withTenant(organizationId, async (tx) => {
    const [org, brands, members, preferences] = await Promise.all([
      tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true, slug: true } }),
      tx.brand.findMany({ where: { organizationId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      tx.membership.findMany({
        where: { organizationId },
        orderBy: { createdAt: "asc" },
        select: { role: true, user: { select: { id: true, email: true } } },
      }),
      tx.notificationPreference.findMany({
        where: { organizationId },
        select: { userId: true, disabledKinds: true, mutedBrandIds: true },
      }),
    ]);
    return { org, brands, members, preferences };
  });
  const owner = loaded.members.find((m) => m.role === "owner");
  if (!owner || loaded.brands.length === 0) return { sent: 0, reason: owner ? "no brands" : "no owner" };
  const ctx = await resolveTenantById(owner.user.id, organizationId);

  const summaries: (WeeklyBrandSummary & { id: string })[] = [];
  for (const brand of loaded.brands) {
    const c = await getConversion(ctx, brand.id, { days: 7 });
    summaries.push({
      id: brand.id,
      name: brand.name,
      mentionRate: c.totals.mentionRate,
      answers: c.totals.answers,
      visits: c.totals.visits,
      leads: c.totals.leads,
      orders: c.totals.orders,
      revenue: money(c.totals.revenue),
    });
  }

  const prefs = new Map(loaded.preferences.map((p) => [p.userId, p]));
  const recipients = loaded.members.filter(
    (m) => roleHasPermission(m.role, "revenue:read") && shouldNotify(prefs.get(m.user.id), KIND, null),
  );
  const appUrl = (process.env.APP_URL ?? "").replace(/\/$/, "");
  const first = summaries[0]!;
  const url = `${appUrl}/o/${loaded.org.slug}/brands/${first.id}/revenue/conversion?days=7`;
  let sent = 0;
  for (const m of recipients) {
    const result = await sendEmail(
      weeklyReportEmail(m.user.email, { organizationName: loaded.org.name, brands: summaries, url }),
    );
    if (result.delivered) sent++;
  }

  // In-app + webhooks + Slack: visibility only (viewers get in-app alerts but may not see revenue).
  const visibility = summaries
    .map(
      (s) =>
        `${s.name}: ${s.mentionRate === null ? "no answers" : `${Math.round(s.mentionRate * 100)}% of AI answers`}`,
    )
    .join("; ");
  await withTenant(organizationId, (tx) =>
    notifyMembers(
      tx,
      organizationId,
      {
        kind: KIND,
        title: "Your weekly report is ready",
        body: `Last 7 days. ${visibility}. Open Conversion for visits, leads, orders and revenue.`,
        link: `brands/${first.id}/revenue/conversion?days=7`,
        sourceId: weeklySourceId(organizationId, input.week),
      },
      { brandId: null },
    ),
  );
  log.info({ organizationId, brands: summaries.length, recipients: recipients.length, sent }, "weekly report");
  return { sent, recipients: recipients.length, brands: summaries.length };
});

/**
 * Mondays 03:00 UTC: one report job per organization with something to report: brands under
 * monitoring or a connected store. The scheduler context may read those rows, but never brands,
 * prompts or organizations themselves (tenant isolation; see the scheduling tests).
 */
export function weeklyReportDispatcher(queue: JobQueue) {
  return registerSystemJob({ name: "reports.dispatch-weekly", cron: "0 3 * * 1", timeoutSeconds: 300 }, async (l) => {
    const [schedules, stores] = await withScheduler((tx) =>
      Promise.all([
        tx.monitoringSchedule.findMany({
          select: { organizationId: true },
          distinct: ["organizationId"],
          take: 10_000,
        }),
        tx.cmsConnection.findMany({
          where: {
            secret: { not: null },
            OR: [{ kind: "shopify" }, { kind: "wordpress", config: { path: ["orders"], equals: "woocommerce" } }],
          },
          select: { organizationId: true },
          distinct: ["organizationId"],
          take: 10_000,
        }),
      ]),
    );
    const organizations = [...new Set([...schedules, ...stores].map((r) => r.organizationId))];
    const week = new Date().toISOString().slice(0, 10);
    for (const organizationId of organizations)
      await enqueueJob(
        queue,
        weeklyReportJob,
        { week },
        { organizationId, idempotencyKey: `${organizationId}:weekly:${week}` },
      );
    if (organizations.length) l.info({ organizations: organizations.length }, "weekly reports dispatched");
  });
}
