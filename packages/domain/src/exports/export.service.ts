import { notFound, validationFailed } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { requireBrand } from "../brands/brand.service";
import {
  buildResultRows,
  buildVisibilityRows,
  EXPORT_DATASETS,
  RESULTS_COLUMNS,
  toCsv,
  VISIBILITY_COLUMNS,
  type ExportDataset,
} from "./datasets";

const DAY_MS = 24 * 60 * 60 * 1000;
export const EXPORT_MAX_DAYS = 365;
/** Rows read per source; a larger period should be split. */
export const EXPORT_MAX_ROWS = 200_000;

export function parseExportDays(raw: string | null): number {
  const days = raw === null ? 90 : Number(raw);
  if (!Number.isInteger(days) || days < 1 || days > EXPORT_MAX_DAYS)
    throw validationFailed(`days must be a whole number from 1 to ${EXPORT_MAX_DAYS}`);
  return days;
}

/**
 * A14: one brand's daily dataset as CSV. Needs `export:read`, which only roles that can see both
 * visibility and revenue hold; an API key carrying only that scope can read exports and nothing else.
 */
export async function exportDataset(
  ctx: TenantContext,
  brandId: string,
  dataset: string,
  days: number,
): Promise<{ filename: string; csv: string; truncated: boolean }> {
  assertPermission(ctx, "export:read");
  if (!(EXPORT_DATASETS as readonly string[]).includes(dataset)) throw notFound("Dataset");
  const since = new Date(Date.now() - days * DAY_MS);
  return withTenant(ctx.organizationId, async (tx) => {
    const brand = await requireBrand(tx, ctx, brandId);
    const filename = `statwide-${dataset as ExportDataset}-${brand.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${days}d.csv`;
    if (dataset === "visibility") {
      const snapshots = await tx.answerSnapshot.findMany({
        where: { brandId, collectedAt: { gte: since } },
        select: { collectedAt: true, engine: true, mentions: { where: { competitorId: null }, select: { id: true } } },
        take: EXPORT_MAX_ROWS,
      });
      const rows = buildVisibilityRows(
        brand.name,
        snapshots.map((s) => ({ collectedAt: s.collectedAt, engine: s.engine, brandMentioned: s.mentions.length > 0 })),
      );
      return { filename, csv: toCsv(VISIBILITY_COLUMNS, rows), truncated: snapshots.length >= EXPORT_MAX_ROWS };
    }
    const site = await tx.trackingSite.findFirst({ where: { brandId }, select: { id: true } });
    const [visits, leads, orders] = await Promise.all([
      site
        ? tx.trackedSession.findMany({
            where: { siteId: site.id, startedAt: { gte: since } },
            select: { startedAt: true, channel: true, aiEngine: true },
            take: EXPORT_MAX_ROWS,
          })
        : [],
      tx.lead.findMany({
        where: { brandId, status: { not: "spam" }, createdAt: { gte: since } },
        select: { createdAt: true, channel: true, aiEngine: true },
        take: EXPORT_MAX_ROWS,
      }),
      tx.storeOrder.findMany({
        where: { brandId, cancelled: false, orderedAt: { gte: since } },
        select: { orderedAt: true, channel: true, aiEngine: true, currency: true, totalMicros: true },
        take: EXPORT_MAX_ROWS,
      }),
    ]);
    const rows = buildResultRows(brand.name, { visits, leads, orders });
    const truncated = [visits, leads, orders].some((r) => r.length >= EXPORT_MAX_ROWS);
    return { filename, csv: toCsv(RESULTS_COLUMNS, rows), truncated };
  });
}
