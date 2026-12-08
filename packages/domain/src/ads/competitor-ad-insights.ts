const DAY_MS = 86_400_000;
/** An ad running at least this long is likely working for the advertiser. */
export const LONG_RUNNING_DAYS = 30;

export interface InsightAd {
  id: string;
  source: string;
  platform: string;
  titles: string[];
  captions: string[];
  linkUrl: string | null;
  publisherPlatforms: string[];
  languages: string[];
  deliveryStart: Date | null;
  deliveryStop: Date | null;
  firstSeenAt: Date;
}

export interface Counted {
  value: string;
  count: number;
  adIds: string[];
}

export interface CompetitorAdInsights {
  total: number;
  /** Ads from an ad library API with no end date. Manually saved ads have no known status. */
  active: string[];
  new7: string[];
  new30: string[];
  longRunning: { id: string; days: number }[];
  landingDomains: Counted[];
  headlines: Counted[];
  placements: Counted[];
  languages: Counted[];
}

function count(values: { id: string; values: string[] }[], take = 5): Counted[] {
  const byValue = new Map<string, Set<string>>();
  for (const { id, values: list } of values) {
    for (const value of new Set(list)) {
      if (!byValue.has(value)) byValue.set(value, new Set());
      byValue.get(value)!.add(id);
    }
  }
  return [...byValue]
    .map(([value, ids]) => ({ value, count: ids.size, adIds: [...ids] }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    .slice(0, take);
}

function host(value: string): string | null {
  const text = value.trim().toLowerCase();
  if (!text) return null;
  try {
    return new URL(/^https?:\/\//.test(text) ? text : `https://${text}`).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * Rules `competitor-ads-v1`: counts over the stored ads only, each with the ads it counts. A new
 * ad is one that started (or, without a start date, was first seen) in the window.
 */
export function competitorAdInsights(ads: InsightAd[], now = new Date()): CompetitorAdInsights {
  const started = (ad: InsightAd) => ad.deliveryStart ?? ad.firstSeenAt;
  const since = (days: number) => now.getTime() - days * DAY_MS;
  const active = ads.filter((ad) => ad.source !== "manual" && ad.deliveryStop === null);
  return {
    total: ads.length,
    active: active.map((ad) => ad.id),
    new7: ads.filter((ad) => started(ad).getTime() >= since(7)).map((ad) => ad.id),
    new30: ads.filter((ad) => started(ad).getTime() >= since(30)).map((ad) => ad.id),
    longRunning: active
      .filter((ad) => ad.deliveryStart !== null)
      .map((ad) => ({ id: ad.id, days: Math.floor((now.getTime() - ad.deliveryStart!.getTime()) / DAY_MS) }))
      .filter((ad) => ad.days >= LONG_RUNNING_DAYS)
      .sort((a, b) => b.days - a.days)
      .slice(0, 5),
    landingDomains: count(
      ads.map((ad) => ({
        id: ad.id,
        values: [...ad.captions, ...(ad.linkUrl ? [ad.linkUrl] : [])].map(host).filter((h): h is string => !!h),
      })),
    ),
    headlines: count(ads.map((ad) => ({ id: ad.id, values: ad.titles.map((t) => t.trim()).filter(Boolean) }))),
    placements: count(ads.map((ad) => ({ id: ad.id, values: ad.publisherPlatforms }))),
    languages: count(ads.map((ad) => ({ id: ad.id, values: ad.languages }))),
  };
}
