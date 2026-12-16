import { conflict, isUuid, notFound } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";

export const REPORT_FREQUENCIES = ["weekly", "monthly"] as const;
export type ReportFrequency = (typeof REPORT_FREQUENCIES)[number];
export const MAX_REPORT_RECIPIENTS = 10;
const SEND_HOUR_UTC = 6;

/**
 * Next delivery strictly after `from`: Mondays 06:00 UTC (weekly) or the 1st of the month 06:00
 * UTC (monthly).
 */
export function nextDelivery(from: Date, frequency: ReportFrequency): Date {
  if (frequency === "weekly") {
    const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), SEND_HOUR_UTC));
    d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7));
    if (d <= from) d.setUTCDate(d.getUTCDate() + 7);
    return d;
  }
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1, SEND_HOUR_UTC));
  if (d <= from) d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

const recipientsSchema = z.string().transform((value, ctx) => {
  const emails = [
    ...new Set(
      value
        .split(/[\s,;]+/)
        .filter(Boolean)
        .map((e) => e.toLowerCase()),
    ),
  ];
  const bad = emails.find((e) => !z.email().safeParse(e).success);
  if (bad) {
    ctx.addIssue({ code: "custom", message: `“${bad}” is not an email address` });
    return z.NEVER;
  }
  if (emails.length === 0 || emails.length > MAX_REPORT_RECIPIENTS) {
    ctx.addIssue({ code: "custom", message: `List 1 to ${MAX_REPORT_RECIPIENTS} email addresses` });
    return z.NEVER;
  }
  return emails;
});

export const reportScheduleSchema = z.discriminatedUnion("frequency", [
  z.object({ frequency: z.literal("off") }),
  z.object({ frequency: z.enum(REPORT_FREQUENCIES), recipients: recipientsSchema }),
]);

/**
 * A16: emails a report link's headline figures and link to client recipients weekly or monthly.
 * Admins only (report:share), at most 10 recipients; revoked or expired links stop sending.
 */
export async function setReportSchedule(ctx: TenantContext, linkId: string, raw: unknown, now = new Date()) {
  assertPermission(ctx, "report:share");
  if (!isUuid(linkId)) throw notFound("Report link");
  const input = parseInput(reportScheduleSchema, raw);
  return withTenant(ctx.organizationId, async (tx) => {
    const link = await tx.reportLink.findFirst({
      where: { id: linkId },
      select: { id: true, revokedAt: true, expiresAt: true, tokenSealed: true },
    });
    if (!link) throw notFound("Report link");
    const data =
      input.frequency === "off"
        ? { frequency: null, recipients: [], nextSendAt: null }
        : { frequency: input.frequency, recipients: input.recipients, nextSendAt: nextDelivery(now, input.frequency) };
    if (input.frequency !== "off") {
      if (link.revokedAt || (link.expiresAt && link.expiresAt <= now)) throw conflict("This link no longer works");
      if (!link.tokenSealed) throw conflict("This link was created before scheduled emails; create a new link");
    }
    await tx.reportLink.update({ where: { id: link.id }, data });
    await recordAudit(tx, ctx, {
      action: "report.schedule_updated",
      targetType: "report_link",
      targetId: link.id,
      metadata: { frequency: data.frequency, recipients: data.recipients.length },
    });
    return data;
  });
}
