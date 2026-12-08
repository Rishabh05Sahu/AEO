import type { Tx } from "@acknowleg/db";
import type { AnswerFacts, MetricDefinition } from "./detect/types";

/** Results compare a metric over this window at baseline time and now. */
export const RESULT_WINDOW_DAYS = 14;
/** Fewer answers than this and a value is shown as "not enough answers", not as a result. */
export const MIN_MEASURED_ANSWERS = 5;

/** Answers for a brand in (from, to], with what the detectors and metrics need. */
export async function loadAnswerFacts(tx: Tx, brandId: string, from: Date, to: Date): Promise<AnswerFacts[]> {
  const rows = await tx.answerSnapshot.findMany({
    where: { brandId, collectedAt: { gt: from, lte: to } },
    select: {
      id: true,
      collectedAt: true,
      promptRun: { select: { promptId: true } },
      mentions: { select: { competitorId: true, position: true } },
      citations: { select: { domain: true, owner: true } },
    },
    orderBy: { collectedAt: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    promptId: r.promptRun.promptId,
    collectedAt: r.collectedAt,
    mentions: r.mentions,
    citations: r.citations,
  }));
}

/** One metric value from answers, by its definition (pure). */
export function metricValue(
  answers: AnswerFacts[],
  metric: MetricDefinition,
): { value: number | null; answers: number } {
  const scoped =
    metric.kind === "prompt_mention_rate" ? answers.filter((a) => a.promptId === metric.promptId) : answers;
  if (scoped.length === 0) return { value: null, answers: 0 };
  const hit = (a: AnswerFacts) => {
    switch (metric.kind) {
      case "brand_mention_rate":
      case "prompt_mention_rate":
        return a.mentions.some((m) => m.competitorId === null);
      case "competitor_mention_rate":
        return a.mentions.some((m) => m.competitorId === metric.competitorId);
      case "domain_citation_rate":
        return a.citations.some((c) => c.domain === metric.domain);
    }
  };
  return { value: Math.round((scoped.filter(hit).length / scoped.length) * 1000) / 1000, answers: scoped.length };
}

/** The metric over the window ending at `at`, measured from stored answers. */
export async function measureMetric(
  tx: Tx,
  brandId: string,
  metric: MetricDefinition,
  at: Date,
  windowDays = RESULT_WINDOW_DAYS,
) {
  const from = new Date(at.getTime() - windowDays * 86_400_000);
  return metricValue(await loadAnswerFacts(tx, brandId, from, at), metric);
}
