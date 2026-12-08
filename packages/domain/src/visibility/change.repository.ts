import type { Tx } from "@acknowleg/db";
import { diffAnswers, type AnswerDiff, type AnswerEvidence } from "./change-detection";

const evidenceSelect = {
  mentions: { select: { competitorId: true, position: true } },
  citations: { select: { domain: true } },
} as const;

type EvidenceRow = {
  mentions: { competitorId: string | null; position: number }[];
  citations: { domain: string }[];
};

function toEvidence(row: EvidenceRow): AnswerEvidence {
  return {
    brandPosition: row.mentions.find((m) => m.competitorId === null)?.position ?? null,
    competitorIds: row.mentions.flatMap((m) => (m.competitorId ? [m.competitorId] : [])),
    domains: row.citations.map((c) => c.domain),
  };
}

/**
 * Compares a just-saved snapshot with the previous answer to the same prompt from the same engine
 * and records the difference, if any. Runs in the snapshot's transaction, so both commit together.
 */
export async function recordAnswerChange(
  tx: Tx,
  snapshot: { id: string; organizationId: string; brandId: string; engine: string; collectedAt: Date },
  promptId: string,
  competitorNames: ReadonlyMap<string, string>,
): Promise<{ id: string; diff: AnswerDiff } | null> {
  const [current, previous] = await Promise.all([
    tx.answerSnapshot.findUniqueOrThrow({ where: { id: snapshot.id }, select: evidenceSelect }),
    tx.answerSnapshot.findFirst({
      where: {
        brandId: snapshot.brandId,
        engine: snapshot.engine,
        promptRun: { promptId },
        collectedAt: { lt: snapshot.collectedAt },
      },
      orderBy: { collectedAt: "desc" },
      select: { id: true, ...evidenceSelect },
    }),
  ]);
  if (!previous) return null;

  const diff = diffAnswers(toEvidence(previous), toEvidence(current), competitorNames);
  if (!diff) return null;
  const change = await tx.answerChange.create({
    data: {
      ...diff,
      organizationId: snapshot.organizationId,
      brandId: snapshot.brandId,
      promptId,
      engine: snapshot.engine,
      snapshotId: snapshot.id,
      previousSnapshotId: previous.id,
    },
    select: { id: true },
  });
  return { id: change.id, diff };
}
