import { getClaimChecker } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { checkSnapshotClaims } from "./check-answer";
import { BACKFILL_BATCH, checkAnswersJob, FACTCHECK_WINDOW_DAYS } from "./factcheck.schema";

/** Recent answers that mention the brand and were not checked yet (or whose check failed). */
export async function uncheckedSnapshots(organizationId: string, brandId: string, limit: number) {
  const since = new Date(Date.now() - FACTCHECK_WINDOW_DAYS * 86_400_000);
  return withTenant(organizationId, (tx) =>
    tx.answerSnapshot.findMany({
      where: {
        organizationId,
        brandId,
        collectedAt: { gte: since },
        mentions: { some: { competitorId: null } },
        OR: [{ claimCheck: null }, { claimCheck: { status: "failed" } }],
      },
      orderBy: { collectedAt: "desc" },
      take: limit,
      select: { id: true },
    }),
  );
}

export const checkAnswersRegistration = registerJob(checkAnswersJob, async (ctx) => {
  const checker = getClaimChecker();
  if (!checker) throw new NonRetryableJobError("No AI model is configured to check claims");
  const batch = await uncheckedSnapshots(ctx.organizationId, ctx.input.brandId, BACKFILL_BATCH);
  let checked = 0;
  let failed = 0;
  let contradictions = 0;
  let budgetExhausted = false;
  for (const [index, { id }] of batch.entries()) {
    try {
      const outcome = await checkSnapshotClaims(ctx.organizationId, id, ctx.jobRunId, checker);
      if (outcome.status === "budget_exhausted") {
        budgetExhausted = true;
        break;
      }
      if (outcome.status === "checked") {
        checked += 1;
        contradictions += outcome.contradictions;
      }
    } catch (error) {
      failed += 1;
      ctx.log.warn({ err: error, snapshotId: id }, "claim check failed");
    }
    await ctx.setProgress(Math.round(((index + 1) / batch.length) * 100));
  }
  return { checked, failed, contradictions, budgetExhausted };
});
