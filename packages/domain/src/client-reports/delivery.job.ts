import { createLogger } from "@statwide/core";
import { decryptSecret } from "@statwide/core/secrets";
import { withScheduler, withTenant } from "@statwide/db";
import { defineJob, enqueueJob, registerJob, registerSystemJob, type JobQueue } from "@statwide/jobs";
import { z } from "zod";
import { clientReportEmail, sendEmail } from "../email";
import { getSharedReport, reportTokenContext } from "./client-report.service";
import { nextDelivery, REPORT_FREQUENCIES } from "./schedule";

const log = createLogger("client-reports");

export const clientReportEmailJob = defineJob({
  name: "reports.client-report-email",
  input: z.object({ linkId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 300,
  timeoutSeconds: 300,
  concurrency: 2,
});

function money(revenue: Record<string, string>): string {
  const parts = Object.entries(revenue).map(
    ([currency, micros]) =>
      `${currency} ${(Number(BigInt(micros) / 10_000n) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  );
  return parts.length ? parts.join(" + ") : "none";
}

/**
 * A16: sends one due report link to its recipients, then moves it to its next date. A link that
 * is not due (already sent by an earlier attempt), revoked or expired sends nothing; a revoked or
 * expired link also loses its schedule.
 */
export const clientReportEmailRegistration = registerJob(
  clientReportEmailJob,
  async ({ organizationId, input }, now = new Date()) => {
    const link = await withTenant(organizationId, (tx) =>
      tx.reportLink.findFirst({
        where: { id: input.linkId },
        select: {
          id: true,
          tokenSealed: true,
          recipients: true,
          frequency: true,
          nextSendAt: true,
          revokedAt: true,
          expiresAt: true,
          createdById: true,
        },
      }),
    );
    if (!link?.frequency || !link.nextSendAt || link.nextSendAt > now) return { sent: 0, reason: "not due" };
    const frequency = REPORT_FREQUENCIES.find((f) => f === link.frequency);
    const stop = () =>
      withTenant(organizationId, (tx) =>
        tx.reportLink.update({ where: { id: link.id }, data: { frequency: null, nextSendAt: null } }),
      );
    if (!frequency || !link.tokenSealed || link.revokedAt || (link.expiresAt && link.expiresAt <= now)) {
      await stop();
      return { sent: 0, reason: "link no longer works" };
    }
    const token = decryptSecret(link.tokenSealed, reportTokenContext(organizationId));
    const report = await getSharedReport(token, now, { touch: false });
    const next = { lastSentAt: now, nextSendAt: nextDelivery(now, frequency) };
    if (!report) {
      // The creator lost access: the link shows nothing, so nothing is sent until it works again.
      await withTenant(organizationId, (tx) => tx.reportLink.update({ where: { id: link.id }, data: next }));
      return { sent: 0, reason: "report unavailable" };
    }
    const creator = await withTenant(organizationId, (tx) =>
      tx.user.findFirst({ where: { id: link.createdById }, select: { email: true } }),
    );
    const brand = report.entities.find((e) => e.isBrand);
    // A17: links go out on the agency's own verified domain when it has one.
    const domain = await withTenant(organizationId, (tx) =>
      tx.reportDomain.findFirst({ where: { organizationId, verifiedAt: { not: null } }, select: { domain: true } }),
    );
    const appUrl = domain ? `https://${domain.domain}` : (process.env.APP_URL ?? "").replace(/\/$/, "");
    let sent = 0;
    for (const to of link.recipients) {
      const result = await sendEmail(
        clientReportEmail(to, {
          agencyName: report.branding.name,
          brandName: report.brandName,
          days: report.days,
          answers: report.totalAnswers,
          mentionRate: brand?.mentionRate ?? null,
          shareOfVoice: brand?.shareOfVoice ?? null,
          results: report.results ? { ...report.results, revenue: money(report.results.revenue) } : null,
          url: `${appUrl}/r/${token}`,
          replyTo: creator?.email ?? null,
        }),
      );
      if (result.delivered) sent++;
    }
    await withTenant(organizationId, (tx) => tx.reportLink.update({ where: { id: link.id }, data: next }));
    log.info({ organizationId, linkId: link.id, recipients: link.recipients.length, sent }, "client report sent");
    return { sent, recipients: link.recipients.length };
  },
);

/** Hourly: queues every scheduled link whose date has come (once per link and date). */
export function clientReportDispatcher(queue: JobQueue) {
  return registerSystemJob(
    { name: "reports.dispatch-client-reports", cron: "20 * * * *", timeoutSeconds: 300 },
    async (l) => {
      const due = await withScheduler((tx) =>
        tx.reportLink.findMany({
          where: { frequency: { not: null }, nextSendAt: { lte: new Date() }, revokedAt: null },
          select: { id: true, organizationId: true, nextSendAt: true },
          take: 1_000,
        }),
      );
      for (const link of due) {
        await enqueueJob(
          queue,
          clientReportEmailJob,
          { linkId: link.id },
          { organizationId: link.organizationId, idempotencyKey: `${link.id}:${link.nextSendAt!.toISOString()}` },
        );
      }
      if (due.length) l.info({ links: due.length }, "client reports queued");
    },
  );
}
