import { getFactExtractor } from "@acknowleg/answer-engines";
import { isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import { FACT_PAGE_KINDS } from "./extract-facts";
import { extractFactsJob } from "./extract-facts.job";
import { buildIntegrationMatrix } from "./integration-matrix";

const RECENT_CHANGES_LIMIT = 30;
const DEDUPE_WINDOW_MS = 60_000;

/**
 * Latest features and integrations per watched features/integrations page, an integration matrix
 * across competitors (literal names, no estimation) and the newest changes.
 */
export async function getCompetitorFacts(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [pages, changes] = await Promise.all([
      tx.competitorPage.findMany({
        where: { brandId, kind: { in: [...FACT_PAGE_KINDS] } },
        orderBy: [{ competitor: { name: "asc" } }, { kind: "asc" }],
        select: {
          id: true,
          url: true,
          kind: true,
          competitorId: true,
          competitor: { select: { name: true } },
          snapshots: {
            orderBy: { fetchedAt: "desc" },
            take: 1,
            select: { fetchedAt: true, facts: { include: { facts: { orderBy: { line: "asc" } } } } },
          },
        },
      }),
      tx.factChangeRecord.findMany({
        where: { brandId },
        orderBy: { detectedAt: "desc" },
        take: RECENT_CHANGES_LIMIT,
        include: { page: { select: { url: true, competitor: { select: { name: true } } } } },
      }),
    ]);
    const rows = pages.map((page) => ({
      id: page.id,
      url: page.url,
      kind: page.kind,
      competitorId: page.competitorId,
      competitorName: page.competitor.name,
      snapshotAt: page.snapshots[0]?.fetchedAt ?? null,
      extraction: page.snapshots[0]?.facts ?? null,
    }));
    return {
      available: getFactExtractor() !== null,
      pages: rows,
      integrationMatrix: buildIntegrationMatrix(rows),
      changes,
    };
  });
}

/** Re-reads features and integrations from a page's latest snapshot (e.g. after a failure). */
export async function requestFactExtraction(ctx: TenantContext, queue: JobQueue, brandId: string, pageId: string) {
  assertPermission(ctx, "brand:write");
  if (!getFactExtractor()) throw validationFailed("No AI model is configured to read features");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const page = isUuid(pageId)
      ? await tx.competitorPage.findFirst({ where: { id: pageId, brandId, kind: { in: [...FACT_PAGE_KINDS] } } })
      : null;
    if (!page) throw notFound("Features page");
    await recordAudit(tx, ctx, {
      action: "competitor.facts_requested",
      targetType: "competitor_page",
      targetId: pageId,
    });
  });
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  return enqueueJob(
    queue,
    extractFactsJob,
    { pageId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${pageId}:${bucket}` },
  );
}
