import type { CollectionMethod } from "@acknowleg/answer-engines";
import { withTenant, type Tx } from "@acknowleg/db";
import type { ClassifiedCitation, ExtractedMention } from "./extraction";

/** Loads everything a prompt run needs: the prompt, the brand and its competitors. */
export function loadRunContext(organizationId: string, promptRunId: string) {
  return withTenant(organizationId, (tx) =>
    tx.promptRun.findFirst({
      where: { id: promptRunId, organizationId },
      include: { prompt: true, brand: { include: { competitors: true } } },
    }),
  );
}

export function markRun(
  organizationId: string,
  promptRunId: string,
  data: { status: "running" | "queued" | "failed"; errorMessage?: string | null },
) {
  return withTenant(organizationId, (tx) =>
    tx.promptRun.update({
      where: { id: promptRunId },
      data: { ...data, ...(data.status === "failed" ? { finishedAt: new Date() } : {}) },
    }),
  );
}

export interface SnapshotRecord {
  organizationId: string;
  brandId: string;
  promptRunId: string;
  engine: string;
  model: string;
  collectionMethod: CollectionMethod;
  country: string;
  answerText: string;
  searchQueries: string[];
  providerResponseId: string | null;
  rawStorageKey: string;
  collectedAt: Date;
}

/** Writes the snapshot, its mentions and citations, and completes the run — atomically. */
export async function saveSnapshot(
  tx: Tx,
  snapshot: SnapshotRecord,
  mentions: ExtractedMention[],
  citations: ClassifiedCitation[],
) {
  const { organizationId } = snapshot;
  const created = await tx.answerSnapshot.create({ data: snapshot });
  await tx.brandMention.createMany({
    data: mentions.map((mention) => ({ ...mention, organizationId, snapshotId: created.id })),
  });
  await tx.citation.createMany({
    data: citations.map((citation) => ({ ...citation, organizationId, snapshotId: created.id })),
  });
  await tx.promptRun.update({
    where: { id: snapshot.promptRunId },
    data: { status: "succeeded", errorMessage: null, finishedAt: new Date() },
  });
  return created;
}
