import { getEngineCapabilities } from "@statwide/answer-engines";
import { isUuid, notFound } from "@statwide/core";
import { withTenant } from "@statwide/db";
import type { JobQueue } from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { requireBrand } from "../brands/brand.service";
import { computeEngineVisibility, type EngineVisibility } from "./engine-metrics";
import { computeMarketVisibility, type MarketVisibility } from "./market-metrics";
import { computeVisibility, type VisibilityMetrics } from "./metrics";
import { computePromptVisibility, type PromptSnapshotEvidence, type PromptVisibility } from "./prompt-metrics";
import { computeTopicVisibility, type TopicVisibility } from "./topic-metrics";
import { queueBrandRuns } from "./queue-runs";

const DEFAULT_WINDOW_DAYS = 30;
const RECENT_ANSWERS_LIMIT = 50;
const DAY_MS = 86_400_000;

/** Answer engines this deployment can actually run (credential-dependent). */
export function listAvailableEngines() {
  return getEngineCapabilities();
}

/** Queues one run per active prompt per configured engine, within the monthly call budget. */
export async function requestPromptRuns(ctx: TenantContext, queue: JobQueue, brandId: string) {
  assertPermission(ctx, "visibility:run");
  return queueBrandRuns(queue, ctx.organizationId, brandId, { userId: ctx.userId, source: "manual" });
}

export interface VisibilityOverview extends VisibilityMetrics {
  windowDays: number;
  pendingRuns: number;
  failedRuns: number;
  prompts: PromptVisibility[];
  /** Empty until prompts are grouped into topics. */
  topics: TopicVisibility[];
  engines: EngineVisibility[];
  /** Per country × language; one row when every prompt is in the same market. */
  markets: MarketVisibility[];
}

type MentionRow = { competitorId: string | null; position: number };

function toPromptEvidence(
  snapshot: { promptRun: { promptId: string }; mentions: MentionRow[] },
  competitorNames: Map<string, string>,
): PromptSnapshotEvidence {
  const brand = snapshot.mentions.find((m) => m.competitorId === null);
  const leader = snapshot.mentions.filter((m) => m.competitorId !== null).sort((a, b) => a.position - b.position)[0];
  return {
    promptId: snapshot.promptRun.promptId,
    brandPosition: brand?.position ?? null,
    leadingCompetitor: leader?.competitorId ? (competitorNames.get(leader.competitorId) ?? null) : null,
  };
}

export function getVisibilityOverview(
  ctx: TenantContext,
  brandId: string,
  windowDays = DEFAULT_WINDOW_DAYS,
): Promise<VisibilityOverview> {
  assertPermission(ctx, "visibility:read");
  return withTenant(ctx.organizationId, async (tx) => {
    const brand = await requireBrand(tx, ctx, brandId);
    const since = new Date(Date.now() - windowDays * DAY_MS);
    const [competitors, prompts, snapshots, pendingRuns, failedRuns] = await Promise.all([
      tx.competitor.findMany({ where: { brandId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      tx.prompt.findMany({
        where: { brandId },
        select: { id: true, text: true, country: true, language: true, topic: { select: { id: true, name: true } } },
      }),
      tx.answerSnapshot.findMany({
        where: { brandId, collectedAt: { gte: since } },
        select: {
          collectedAt: true,
          engine: true,
          collectionMethod: true,
          promptRun: { select: { promptId: true } },
          mentions: { select: { competitorId: true, position: true } },
          citations: { select: { domain: true, owner: true } },
        },
      }),
      tx.promptRun.count({ where: { brandId, status: { in: ["queued", "running"] } } }),
      tx.promptRun.count({ where: { brandId, status: "failed", createdAt: { gte: since } } }),
    ]);
    const entities = [
      { competitorId: null, name: brand.name },
      ...competitors.map((c) => ({ competitorId: c.id, name: c.name })),
    ];
    const names = new Map(competitors.map((c) => [c.id, c.name]));
    const evidence = snapshots.map((s) => toPromptEvidence(s, names));
    const promptRows = computePromptVisibility(evidence, prompts);
    return {
      ...computeVisibility(snapshots, entities),
      windowDays,
      pendingRuns,
      failedRuns,
      prompts: promptRows,
      topics: computeTopicVisibility(evidence, prompts),
      engines: computeEngineVisibility(snapshots, brand.name),
      markets: computeMarketVisibility(snapshots, prompts, entities),
    };
  });
}

export async function listRecentRuns(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "visibility:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    return tx.promptRun.findMany({
      where: { brandId },
      orderBy: { createdAt: "desc" },
      take: RECENT_ANSWERS_LIMIT,
      include: {
        prompt: { select: { text: true, country: true } },
        snapshot: {
          select: {
            id: true,
            collectionMethod: true,
            model: true,
            mentions: { select: { competitorId: true, position: true } },
            _count: { select: { citations: true } },
          },
        },
      },
    });
  });
}

/** Full evidence for one answer: text, provenance, mentions and citations. */
export async function getAnswerEvidence(ctx: TenantContext, snapshotId: string) {
  assertPermission(ctx, "visibility:read");
  return withTenant(ctx.organizationId, async (tx) => {
    const snapshot = isUuid(snapshotId)
      ? await tx.answerSnapshot.findFirst({
          where: { id: snapshotId, organizationId: ctx.organizationId },
          include: {
            promptRun: { include: { prompt: { select: { text: true } } } },
            mentions: { orderBy: { position: "asc" } },
            citations: { orderBy: [{ inline: "desc" }, { position: "asc" }] },
            sentiments: { orderBy: { entityName: "asc" } },
            change: true,
          },
        })
      : null;
    if (!snapshot) throw notFound("Answer");
    return snapshot;
  });
}

const RECENT_CHANGES_LIMIT = 20;

/** Most recent structured answer changes for a brand, newest first. */
export async function listRecentChanges(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "visibility:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const changes = await tx.answerChange.findMany({
      where: { brandId },
      orderBy: { createdAt: "desc" },
      take: RECENT_CHANGES_LIMIT,
    });
    const prompts = await tx.prompt.findMany({
      where: { id: { in: [...new Set(changes.map((c) => c.promptId))] } },
      select: { id: true, text: true },
    });
    const promptText = new Map(prompts.map((p) => [p.id, p.text]));
    return changes.map((change) => ({ ...change, promptText: promptText.get(change.promptId) ?? "Deleted prompt" }));
  });
}
