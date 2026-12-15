import { isUuid, notFound } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { isWooOrdersOn } from "../orders/woo-sync.job";
import { buildResults, RESULTS_VERSION } from "./results";

const DAY_MS = 24 * 60 * 60 * 1000;
export const RESULT_PERIODS = [7, 30, 90] as const;
/** Visits read per request; above this the page says the counts are capped. */
const MAX_VISITS = 200_000;

/**
 * RES-01: one table of every source for the brand's period. Visits and leads come from the
 * tracking script; spend from imported ad reports (or API sync later). A lead counts toward the
 * channel of the visit that sent the form.
 */
export async function getChannelResults(ctx: TenantContext, brandId: string, options: { days?: number } = {}) {
  assertPermission(ctx, "revenue:read");
  if (!isUuid(brandId)) throw notFound("Brand");
  const days = RESULT_PERIODS.find((d) => d === options.days) ?? 30;
  const since = new Date(Date.now() - days * DAY_MS);
  const sinceDay = new Date(since.toISOString().slice(0, 10));
  return withTenant(ctx.organizationId, async (tx) => {
    const site = await tx.trackingSite.findFirst({ where: { brandId }, select: { id: true } });
    const [visits, leads, spend, orders] = await Promise.all([
      site
        ? tx.trackedSession.findMany({
            where: { siteId: site.id, startedAt: { gte: since } },
            select: {
              channel: true,
              aiEngine: true,
              utmSource: true,
              referrerHost: true,
              cartAdds: true,
              checkouts: true,
            },
            take: MAX_VISITS,
          })
        : [],
      tx.lead.findMany({
        where: { brandId, createdAt: { gte: since } },
        select: {
          channel: true,
          aiEngine: true,
          status: true,
          session: { select: { utmSource: true, referrerHost: true } },
        },
      }),
      tx.adCampaignDay.groupBy({
        by: ["accountId"],
        where: { day: { gte: sinceDay }, account: { brandId } },
        _sum: { costMicros: true },
      }),
      tx.storeOrder.findMany({
        where: { brandId, orderedAt: { gte: since } },
        select: {
          channel: true,
          aiEngine: true,
          utmSource: true,
          referrerHost: true,
          currency: true,
          totalMicros: true,
          cancelled: true,
          source: true,
        },
        take: MAX_VISITS,
      }),
    ]);
    const connections = await tx.cmsConnection.findMany({
      where: { brandId, kind: { in: ["shopify", "wordpress"] }, secret: { not: null } },
      select: { id: true, kind: true, siteUrl: true, config: true },
    });
    const stores = connections.filter((c) => c.kind === "shopify" || isWooOrdersOn(c.config));
    // ORD-02: WordPress sites that could sync WooCommerce orders once turned on.
    const wooCandidates = connections
      .filter((c) => c.kind === "wordpress" && !isWooOrdersOn(c.config))
      .map((c) => ({ id: c.id, siteUrl: c.siteUrl }));
    const accounts = await tx.adAccount.findMany({
      where: { id: { in: spend.map((s) => s.accountId) } },
      select: { id: true, platform: true, currency: true },
    });
    const byId = new Map(accounts.map((a) => [a.id, a]));
    const result = buildResults({
      visits,
      orders,
      leads: leads.map((l) => ({
        channel: l.channel,
        aiEngine: l.aiEngine,
        status: l.status,
        sessionUtmSource: l.session?.utmSource ?? null,
        sessionReferrerHost: l.session?.referrerHost ?? null,
      })),
      spend: spend.flatMap((s) => {
        const account = byId.get(s.accountId);
        return account
          ? [{ platform: account.platform, currency: account.currency, costMicros: s._sum.costMicros ?? 0n }]
          : [];
      }),
    });
    return {
      ...result,
      days,
      tracking: Boolean(site),
      storeConnections: stores.map((s) => s.id),
      stores: stores.map((s) => ({ id: s.id, kind: s.kind, siteUrl: s.siteUrl })),
      wooCandidates,
      // C1.7: orders the website reported itself (no store connected), labelled as such.
      trackerOrders: orders.some((o) => o.source === "tracker"),
      visitsCapped: visits.length >= MAX_VISITS,
      version: RESULTS_VERSION,
    };
  });
}
