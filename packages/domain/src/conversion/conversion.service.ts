import { withTenant } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { getChannelResults } from "../results/results.service";
import { getVisibilityOverview } from "../visibility/visibility.service";
import { buildConversion, CONVERSION_VERSION } from "./conversion";
import { buildLandingPages } from "./landing-pages";

const DAY_MS = 24 * 60 * 60 * 1000;
/** AI visits read for the landing-page table; above this it says the counts are capped. */
const MAX_AI_VISITS = 100_000;

/** C1.5: landing pages of AI-assistant visits, with the leads and orders they produced. */
async function aiLandingPages(organizationId: string, brandId: string, days: number) {
  const since = new Date(Date.now() - days * DAY_MS);
  return withTenant(organizationId, async (tx) => {
    const site = await tx.trackingSite.findFirst({ where: { brandId }, select: { id: true } });
    const [visits, leads, orders] = await Promise.all([
      site
        ? tx.trackedSession.findMany({
            where: { siteId: site.id, channel: "ai", startedAt: { gte: since } },
            select: { landingPath: true },
            take: MAX_AI_VISITS,
          })
        : [],
      tx.lead.findMany({
        where: { brandId, channel: "ai", status: { not: "spam" }, createdAt: { gte: since } },
        select: { session: { select: { landingPath: true } } },
      }),
      tx.storeOrder.findMany({
        where: { brandId, channel: "ai", cancelled: false, orderedAt: { gte: since } },
        select: { landingPath: true, currency: true, totalMicros: true },
      }),
    ]);
    return {
      landingPages: buildLandingPages({
        visits,
        leads: leads.map((l) => ({ landingPath: l.session?.landingPath ?? null })),
        orders,
      }),
      landingCapped: visits.length >= MAX_AI_VISITS,
    };
  });
}

/**
 * CNV-01: AI visibility, AI traffic, leads, orders and revenue for one brand and period, per
 * assistant, plus the landing pages AI visitors arrive on (C1.5). Needs both visibility and
 * revenue read access.
 */
export async function getConversion(ctx: TenantContext, brandId: string, options: { days?: number } = {}) {
  assertPermission(ctx, "visibility:read");
  assertPermission(ctx, "revenue:read");
  const results = await getChannelResults(ctx, brandId, options);
  const visibility = await getVisibilityOverview(ctx, brandId, results.days);
  const pages = await aiLandingPages(ctx.organizationId, brandId, results.days);
  return {
    ...buildConversion({ engines: visibility.engines, results: results.rows }),
    ...pages,
    days: results.days,
    tracking: results.tracking,
    storeConnections: results.storeConnections,
    version: CONVERSION_VERSION,
  };
}
