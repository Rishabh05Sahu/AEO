import { getPricingExtractor } from "@acknowleg/answer-engines";
import { isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import { extractPricingJob } from "./extract-pricing.job";

const RECENT_CHANGES_LIMIT = 30;
const DEDUPE_WINDOW_MS = 60_000;

/**
 * Current plans per watched pricing page (from its latest snapshot that has an extraction) and
 * the newest plan-level changes. Every plan carries the page line its price was read from.
 */
export async function getCompetitorPricing(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [pages, changes] = await Promise.all([
      tx.competitorPage.findMany({
        where: { brandId, kind: "pricing" },
        orderBy: { competitor: { name: "asc" } },
        select: {
          id: true,
          url: true,
          competitor: { select: { name: true } },
          snapshots: {
            orderBy: { fetchedAt: "desc" },
            take: 1,
            select: { fetchedAt: true, pricing: { include: { plans: { orderBy: { position: "asc" } } } } },
          },
        },
      }),
      tx.pricingChange.findMany({
        where: { brandId },
        orderBy: { detectedAt: "desc" },
        take: RECENT_CHANGES_LIMIT,
        include: { page: { select: { url: true, competitor: { select: { name: true } } } } },
      }),
    ]);
    return {
      available: getPricingExtractor() !== null,
      pages: pages.map((page) => ({
        id: page.id,
        url: page.url,
        competitorName: page.competitor.name,
        snapshotAt: page.snapshots[0]?.fetchedAt ?? null,
        extraction: page.snapshots[0]?.pricing ?? null,
      })),
      changes,
    };
  });
}

/** Re-reads pricing from a page's latest snapshot (e.g. after a failure). */
export async function requestPricingExtraction(ctx: TenantContext, queue: JobQueue, brandId: string, pageId: string) {
  assertPermission(ctx, "brand:write");
  if (!getPricingExtractor()) throw validationFailed("No AI model is configured to read pricing");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const page = isUuid(pageId)
      ? await tx.competitorPage.findFirst({ where: { id: pageId, brandId, kind: "pricing" } })
      : null;
    if (!page) throw notFound("Pricing page");
    await recordAudit(tx, ctx, {
      action: "competitor.pricing_requested",
      targetType: "competitor_page",
      targetId: pageId,
    });
  });
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  return enqueueJob(
    queue,
    extractPricingJob,
    { pageId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${pageId}:${bucket}` },
  );
}
