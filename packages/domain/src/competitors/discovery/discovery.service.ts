import { getEntityExtractor } from "@acknowleg/answer-engines";
import { validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import { discoverCompetitorsJob, discoverOutputSchema } from "./discover.job";
import { rankSuggestions } from "./rank-suggestions";
import { DISCOVERY_WINDOW_DAYS } from "./scan-answers";
import { entityKey } from "./verify-entities";

const DEDUPE_WINDOW_MS = 60_000;
const MAX_SUGGESTIONS = 20;

/** Queues a scan of recent answers for companies that are not tracked yet. */
export async function requestCompetitorDiscovery(ctx: TenantContext, queue: JobQueue, brandId: string) {
  assertPermission(ctx, "brand:write");
  if (!getEntityExtractor()) throw validationFailed("No AI model is configured to find competitors");
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  const { jobRun, deduplicated } = await enqueueJob(
    queue,
    discoverCompetitorsJob,
    { brandId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${brandId}:${bucket}` },
  );
  if (!deduplicated) {
    await withTenant(ctx.organizationId, (tx) =>
      recordAudit(tx, ctx, { action: "competitor.discovery_requested", targetType: "brand", targetId: brandId }),
    );
  }
  return jobRun;
}

/**
 * Companies named in recent answers, ranked by how many answers name them. Tracked and
 * dismissed companies are left out. Counts are measured from stored answers.
 */
export async function getCompetitorSuggestions(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  const since = new Date(Date.now() - DISCOVERY_WINDOW_DAYS * 86_400_000);
  return withTenant(ctx.organizationId, async (tx) => {
    const brand = await requireBrand(tx, ctx, brandId);
    const [entities, decisions, competitors, scanned, answers, latest] = await Promise.all([
      tx.answerEntity.findMany({
        where: { brandId, scan: { snapshot: { collectedAt: { gte: since } } } },
        select: {
          key: true,
          name: true,
          excerpt: true,
          competes: true,
          snapshotId: true,
          scan: { select: { snapshot: { select: { engine: true } } } },
        },
      }),
      tx.competitorSuggestion.findMany({ where: { brandId }, select: { key: true } }),
      tx.competitor.findMany({ where: { brandId }, select: { name: true, aliases: true } }),
      tx.answerEntityScan.count({ where: { brandId, status: "scanned", snapshot: { collectedAt: { gte: since } } } }),
      tx.answerSnapshot.count({ where: { brandId, collectedAt: { gte: since } } }),
      tx.jobRun.findFirst({
        where: {
          organizationId: ctx.organizationId,
          jobName: discoverCompetitorsJob.name,
          input: { path: ["brandId"], equals: brandId },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    const excluded = new Set([
      ...decisions.map((d) => d.key),
      ...[brand.name, ...brand.aliases, ...competitors.flatMap((c) => [c.name, ...c.aliases])].map(entityKey),
    ]);
    const suggestions = rankSuggestions(
      entities.map((e) => ({ ...e, engine: e.scan.snapshot.engine })),
      excluded,
      MAX_SUGGESTIONS,
    );
    const output = discoverOutputSchema.safeParse(latest?.output);
    return {
      available: getEntityExtractor() !== null,
      windowDays: DISCOVERY_WINDOW_DAYS,
      scannedAnswers: scanned,
      totalAnswers: answers,
      latest: latest ? { status: latest.status, output: output.success ? output.data : null } : null,
      suggestions,
    };
  });
}
