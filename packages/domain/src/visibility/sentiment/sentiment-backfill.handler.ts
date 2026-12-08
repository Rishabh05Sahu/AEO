import { getSentimentAnalyzer } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { getStorage, tenantKey } from "@acknowleg/storage";
import { analyzeSnapshotSentiment } from "./analyze-sentiment";
import { BACKFILL_BATCH, BACKFILL_SCAN, sentimentBackfillJob, type SentimentBackfillOutput } from "./sentiment.schema";

/**
 * Newest answers that mention a tracked company and have no sentiment yet. An answer whose
 * model response is already stored was analyzed, but none of its quotes could be verified.
 */
export async function findUnanalyzedSnapshots(organizationId: string, brandId: string): Promise<string[]> {
  const candidates = await withTenant(organizationId, (tx) =>
    tx.answerSnapshot.findMany({
      where: { organizationId, brandId, mentions: { some: {} }, sentiments: { none: {} } },
      orderBy: { collectedAt: "desc" },
      select: { id: true },
      take: BACKFILL_SCAN,
    }),
  );
  const storage = getStorage();
  const unanalyzed: string[] = [];
  for (const { id } of candidates) {
    if (!(await storage.get(tenantKey(organizationId, "sentiment", `${id}.json`)))) unanalyzed.push(id);
  }
  return unanalyzed;
}

export const sentimentBackfillRegistration = registerJob(
  sentimentBackfillJob,
  async (ctx): Promise<SentimentBackfillOutput> => {
    const analyzer = getSentimentAnalyzer();
    if (!analyzer) throw new NonRetryableJobError("No AI model is configured to analyze sentiment");

    const pending = await findUnanalyzedSnapshots(ctx.organizationId, ctx.input.brandId);
    const batch = pending.slice(0, BACKFILL_BATCH);
    let analyzed = 0;
    let failed = 0;
    let budgetExhausted = false;
    for (const [index, snapshotId] of batch.entries()) {
      try {
        const outcome = await analyzeSnapshotSentiment(ctx.organizationId, snapshotId, ctx.jobRunId, analyzer);
        if (outcome.status === "budget_exhausted") {
          budgetExhausted = true;
          break;
        }
        if (outcome.status === "analyzed") analyzed += 1;
      } catch (error) {
        failed += 1;
        ctx.log.warn({ err: error, snapshotId }, "sentiment analysis failed");
      }
      await ctx.setProgress(Math.round(((index + 1) / batch.length) * 100));
    }
    const output = { analyzed, failed, remaining: pending.length - analyzed, budgetExhausted };
    ctx.log.info(output, "sentiment backfill finished");
    return output;
  },
);
