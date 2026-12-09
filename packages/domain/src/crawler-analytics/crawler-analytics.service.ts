import { withTenant } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { requireBrand } from "../brands/brand.service";
import { AI_CRAWLERS } from "../crawler-access/ai-crawlers";
import { RANGE_SOURCES } from "./ip-ranges";

const TOP_PATHS = 10;
const TOP_LANDING = 15;

export interface CrawlerSummary {
  crawler: string;
  operator: string;
  purpose: string;
  hits: number;
  verified: number;
  notInRanges: number;
  /** True when the operator publishes IP ranges, so requests can be verified. */
  verifiable: boolean;
  errors: number;
  firstDay: string;
  lastDay: string;
  topPaths: { path: string; hits: number; lastStatus: number }[];
}

const dayText = (d: Date) => d.toISOString().slice(0, 10);

/**
 * AI crawler activity and AI-referred visits from uploaded access logs, summed over processed
 * uploads. Overlapping uploads would count requests twice, so overlaps are reported.
 */
export async function getCrawlerAnalytics(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [imports, days, paths, referrals] = await Promise.all([
      tx.logImport.findMany({ where: { brandId, drainId: null }, orderBy: { createdAt: "desc" }, take: 20 }),
      tx.crawlerDay.findMany({ where: { brandId } }),
      tx.crawlerPath.findMany({ where: { brandId } }),
      tx.aiReferral.findMany({ where: { brandId } }),
    ]);
    const processed = imports.filter((i) => i.status === "processed" && i.firstSeen && i.lastSeen);
    const overlapping = processed.some((a, i) =>
      processed.slice(i + 1).some((b) => a.firstSeen! <= b.lastSeen! && b.firstSeen! <= a.lastSeen!),
    );

    const crawlers = new Map<string, CrawlerSummary>();
    for (const d of days) {
      const meta = AI_CRAWLERS.find((c) => c.token === d.crawler);
      const s = crawlers.get(d.crawler) ?? {
        crawler: d.crawler,
        operator: d.operator,
        purpose: meta?.purpose ?? "unknown",
        hits: 0,
        verified: 0,
        notInRanges: 0,
        verifiable: d.crawler in RANGE_SOURCES,
        errors: 0,
        firstDay: dayText(d.day),
        lastDay: dayText(d.day),
        topPaths: [],
      };
      s.hits += d.hits;
      s.errors += d.client4xx + d.server5xx;
      if (d.verification === "verified") s.verified += d.hits;
      if (d.verification === "not_in_ranges") s.notInRanges += d.hits;
      if (dayText(d.day) < s.firstDay) s.firstDay = dayText(d.day);
      if (dayText(d.day) > s.lastDay) s.lastDay = dayText(d.day);
      crawlers.set(d.crawler, s);
    }
    const pathHits = new Map<string, { path: string; hits: number; lastStatus: number; lastSeen: Date }>();
    for (const p of paths) {
      const key = `${p.crawler}|${p.path}`;
      const e = pathHits.get(key) ?? { path: p.path, hits: 0, lastStatus: p.lastStatus, lastSeen: p.lastSeen };
      e.hits += p.hits;
      if (p.lastSeen >= e.lastSeen) Object.assign(e, { lastStatus: p.lastStatus, lastSeen: p.lastSeen });
      pathHits.set(key, e);
    }
    for (const s of crawlers.values()) {
      s.topPaths = [...pathHits]
        .filter(([k]) => k.startsWith(`${s.crawler}|`))
        .map(([, v]) => v)
        .sort((a, b) => b.hits - a.hits || a.path.localeCompare(b.path))
        .slice(0, TOP_PATHS)
        .map(({ path, hits, lastStatus }) => ({ path, hits, lastStatus }));
    }

    const sources = new Map<string, number>();
    const landing = new Map<string, { source: string; path: string; visits: number }>();
    for (const r of referrals) {
      sources.set(r.source, (sources.get(r.source) ?? 0) + r.visits);
      const key = `${r.source}|${r.path}`;
      const e = landing.get(key) ?? { source: r.source, path: r.path, visits: 0 };
      e.visits += r.visits;
      landing.set(key, e);
    }
    return {
      imports,
      overlapping,
      crawlers: [...crawlers.values()].sort((a, b) => b.hits - a.hits),
      referralSources: [...sources].map(([source, visits]) => ({ source, visits })).sort((a, b) => b.visits - a.visits),
      landingPages: [...landing.values()].sort((a, b) => b.visits - a.visits).slice(0, TOP_LANDING),
    };
  });
}
