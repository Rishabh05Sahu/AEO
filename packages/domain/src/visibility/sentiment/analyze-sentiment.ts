import {
  getSentimentAnalyzer,
  SENTIMENT_CLASSIFIER_VERSION,
  type SentimentAnalyzer,
  type SentimentEntity,
} from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { tenantKey } from "@acknowleg/storage";
import { ANSWER_ENGINE_CALL, recordUsage, remainingAnswerEngineCalls } from "../../usage";
import { loadRawAnswer, saveRawAnswer } from "../raw-answer-store";
import { verifySentiment, type SentimentTarget } from "./verify-sentiment";

export type SentimentOutcome =
  | { status: "analyzed"; kept: number; dropped: number; droppedDescriptors: number }
  | { status: "already_analyzed" | "no_mentions" | "not_configured" | "budget_exhausted" | "missing" };

async function loadTargets(organizationId: string, snapshotId: string) {
  return withTenant(organizationId, async (tx) => {
    const snapshot = await tx.answerSnapshot.findFirst({
      where: { id: snapshotId, organizationId },
      select: {
        answerText: true,
        brandId: true,
        brand: { select: { name: true, aliases: true } },
        mentions: { select: { competitorId: true, competitor: { select: { name: true, aliases: true } } } },
        _count: { select: { sentiments: true } },
      },
    });
    return snapshot;
  });
}

/**
 * Classifies how one stored answer portrays each company it mentions, then keeps only results
 * whose quotes are found in the answer. Idempotent: an analyzed snapshot is skipped, and a
 * retry reuses the stored model response instead of paying again.
 */
export async function analyzeSnapshotSentiment(
  organizationId: string,
  snapshotId: string,
  jobRunId: string,
  analyzer: SentimentAnalyzer | null = getSentimentAnalyzer(),
): Promise<SentimentOutcome> {
  const snapshot = await loadTargets(organizationId, snapshotId);
  if (!snapshot) return { status: "missing" };
  if (snapshot._count.sentiments > 0) return { status: "already_analyzed" };
  if (snapshot.mentions.length === 0) return { status: "no_mentions" };
  if (!analyzer) return { status: "not_configured" };

  const targets = new Map<string, SentimentTarget>();
  const entities: SentimentEntity[] = snapshot.mentions.map((mention, index) => {
    const ref = `E${index + 1}`;
    const source = mention.competitor ?? snapshot.brand;
    targets.set(ref, { competitorId: mention.competitorId, name: source.name, aliases: source.aliases });
    return { ref, name: source.name, aliases: source.aliases };
  });

  const key = tenantKey(organizationId, "sentiment", `${snapshotId}.json`);
  let raw = await loadRawAnswer(key);
  if (!raw) {
    const remaining = await withTenant(organizationId, (tx) => remainingAnswerEngineCalls(tx, organizationId));
    if (remaining <= 0) return { status: "budget_exhausted" };
    raw = await analyzer.analyze({ answerText: snapshot.answerText, entities });
    await saveRawAnswer(key, raw);
    const { usage } = analyzer.parse(raw);
    await withTenant(organizationId, (tx) =>
      recordUsage(tx, organizationId, {
        meter: ANSWER_ENGINE_CALL,
        provider: raw!.engine,
        model: raw!.model,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        jobRunId,
      }),
    );
  }

  const verified = verifySentiment(snapshot.answerText, targets, analyzer.parse(raw).results);
  await withTenant(organizationId, (tx) =>
    tx.answerSentiment.createMany({
      data: verified.kept.map((row) => ({
        ...row,
        organizationId,
        brandId: snapshot.brandId,
        snapshotId,
        engine: raw.engine,
        model: raw.model,
        classifierVersion: SENTIMENT_CLASSIFIER_VERSION,
      })),
      skipDuplicates: true,
    }),
  );
  return {
    status: "analyzed",
    kept: verified.kept.length,
    dropped: verified.dropped,
    droppedDescriptors: verified.droppedDescriptors,
  };
}
