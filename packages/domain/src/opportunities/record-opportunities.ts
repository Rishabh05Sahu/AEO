import { withTenant, type Prisma } from "@acknowleg/db";
import { notifyMembers } from "../notifications";
import { DETECTOR_VERSION, type Candidate, type OpportunityType } from "./detect/types";

/** New opportunities at or above this score alert members (kind "opportunity.new"). */
export const ALERT_SCORE = 70;
const toJson = (value: unknown) => value as Prisma.InputJsonValue;

/**
 * Upserts detected opportunities by (brand, type, key). A resolved one that is detected again is
 * reopened; an expired snooze reopens; dismissed and converted stay as they are. Open or snoozed
 * opportunities that were not detected again, of a type whose detector ran, are resolved.
 */
export async function recordOpportunities(
  organizationId: string,
  brandId: string,
  detected: { candidates: Candidate[]; ran: Set<OpportunityType> },
  now = new Date(),
) {
  return withTenant(organizationId, async (tx) => {
    const existing = await tx.opportunity.findMany({ where: { brandId } });
    const byKey = new Map(existing.map((o) => [`${o.type}|${o.key}`, o]));
    const seen = new Set<string>();
    let created = 0;
    let reopened = 0;
    const alerts: { id: string; title: string; reason: string }[] = [];

    for (const candidate of detected.candidates) {
      const id = `${candidate.type}|${candidate.key}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const fields = {
        title: candidate.title,
        reason: candidate.reason,
        suggestion: candidate.suggestion,
        score: candidate.score,
        evidence: toJson(candidate.evidence),
        metric: candidate.metric ? toJson(candidate.metric) : undefined,
        detectorVersion: DETECTOR_VERSION,
        lastSeenAt: now,
      };
      const previous = byKey.get(id);
      if (!previous) {
        const opportunity = await tx.opportunity.create({
          data: { ...fields, organizationId, brandId, type: candidate.type, key: candidate.key, firstSeenAt: now },
        });
        created += 1;
        if (candidate.score >= ALERT_SCORE) alerts.push(opportunity);
        continue;
      }
      const reopen =
        previous.status === "resolved" ||
        (previous.status === "snoozed" && previous.snoozedUntil !== null && previous.snoozedUntil <= now);
      if (reopen) reopened += 1;
      await tx.opportunity.update({
        where: { id: previous.id },
        data: { ...fields, ...(reopen ? { status: "open", snoozedUntil: null } : {}) },
      });
    }

    const stale = existing.filter(
      (o) =>
        (o.status === "open" || o.status === "snoozed") &&
        !seen.has(`${o.type}|${o.key}`) &&
        detected.ran.has(o.type as OpportunityType),
    );
    if (stale.length) {
      await tx.opportunity.updateMany({
        where: { id: { in: stale.map((o) => o.id) } },
        data: { status: "resolved", snoozedUntil: null },
      });
    }
    for (const alert of alerts) {
      await notifyMembers(
        tx,
        organizationId,
        {
          kind: "opportunity.new",
          title: alert.title,
          body: alert.reason.slice(0, 280),
          link: `brands/${brandId}/opportunities`,
          sourceId: alert.id,
        },
        { brandId },
      );
    }
    return { detected: seen.size, created, reopened, resolved: stale.length };
  });
}
