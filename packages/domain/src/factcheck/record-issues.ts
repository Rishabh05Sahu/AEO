import { randomUUID } from "node:crypto";
import type { BrandClaim, Tx } from "@acknowleg/db";
import { notifyMembers } from "../notifications";
import { excerptKey, severityFor } from "./severity";

interface IssueContext {
  organizationId: string;
  brandId: string;
  snapshotId: string;
  brandName: string;
}

/**
 * Turns verified contradictions into issues: a new wrong statement opens an issue and alerts
 * members; a repeat adds an occurrence (raising severity at the threshold) and reopens a resolved
 * issue, since the statement is back. Dismissed issues stay dismissed. Returns new or reopened issues.
 */
export async function recordIssues(
  tx: Tx,
  ctx: IssueContext,
  contradictions: { claim: BrandClaim; excerpt: string }[],
): Promise<number> {
  let alerted = 0;
  for (const { claim, excerpt } of contradictions) {
    const key = excerptKey(excerpt);
    const existing = await tx.factIssue.findUnique({
      where: { brandId_claimId_excerptKey: { brandId: ctx.brandId, claimId: claim.id, excerptKey: key } },
    });
    let issueId: string;
    let alert: "new" | "back" | null;
    if (!existing) {
      const created = await tx.factIssue.create({
        data: {
          organizationId: ctx.organizationId,
          brandId: ctx.brandId,
          claimId: claim.id,
          excerptKey: key,
          excerpt,
          severity: severityFor(claim.type, 1),
          firstSnapshotId: ctx.snapshotId,
          lastSnapshotId: ctx.snapshotId,
        },
      });
      issueId = created.id;
      alert = "new";
    } else {
      const occurrences = existing.occurrences + 1;
      const reopen = existing.status === "resolved";
      await tx.factIssue.update({
        where: { id: existing.id },
        data: {
          occurrences,
          severity: severityFor(claim.type, occurrences),
          lastSnapshotId: ctx.snapshotId,
          lastSeenAt: new Date(),
          ...(reopen ? { status: "open", decidedAt: null, decidedById: null } : {}),
        },
      });
      issueId = existing.id;
      alert = reopen ? "back" : null;
    }
    if (!alert) continue;
    alerted += 1;
    await notifyMembers(
      tx,
      ctx.organizationId,
      {
        kind: "factcheck.issue_opened",
        title:
          alert === "new"
            ? `AI answer contradicts a ${ctx.brandName} ${claim.type} claim`
            : `A resolved ${claim.type} issue is back`,
        body: `"${excerpt.slice(0, 160)}" vs your claim: "${claim.text.slice(0, 160)}"`,
        link: `brands/${ctx.brandId}/facts`,
        // A new issue alerts once (its id); a reopening is a separate event (each answer is checked once).
        sourceId: alert === "new" ? issueId : randomUUID(),
      },
      { brandId: ctx.brandId },
    );
  }
  return alerted;
}
