import { aiReferralSource, crawlerFor } from "./classify";
import type { LogEntry } from "./log-line";

/**
 * How a crawler request's origin was checked against the operator's published IP ranges:
 * verified (inside), not_in_ranges (outside: likely spoofed), no_published_ranges (operator
 * publishes none), ranges_unavailable (the range file could not be fetched).
 */
export type Verification = "verified" | "not_in_ranges" | "no_published_ranges" | "ranges_unavailable";

export interface CrawlerDay {
  day: string;
  crawler: string;
  operator: string;
  verification: Verification;
  hits: number;
  ok2xx: number;
  redirect3xx: number;
  client4xx: number;
  server5xx: number;
}

export interface CrawlerPath {
  crawler: string;
  path: string;
  hits: number;
  lastStatus: number;
  lastSeen: Date;
}

export interface ReferralDay {
  day: string;
  source: string;
  path: string;
  visits: number;
}

export interface Aggregates {
  crawlerDays: CrawlerDay[];
  crawlerPaths: CrawlerPath[];
  referrals: ReferralDay[];
  crawlerHits: number;
  referralVisits: number;
  /** Requests read, and the earliest and latest request time (null when none). */
  parsed: number;
  first: Date | null;
  last: Date | null;
}

/** Most-visited paths kept per crawler; the rest only count toward daily totals. */
export const PATHS_PER_CRAWLER = 50;

const emptyDay = (day: string, crawler: string, operator: string, verification: Verification): CrawlerDay => ({
  day,
  crawler,
  operator,
  verification,
  hits: 0,
  ok2xx: 0,
  redirect3xx: 0,
  client4xx: 0,
  server5xx: 0,
});

/**
 * Incremental aggregation, one request at a time, so a large log is never held in memory.
 * IP addresses are used only for verification and never leave the aggregator.
 */
export function createAggregator(verify: (crawler: string, ip: string) => Verification) {
  const days = new Map<string, CrawlerDay>();
  const paths = new Map<string, CrawlerPath>();
  const referrals = new Map<string, ReferralDay>();
  const totals = { crawlerHits: 0, referralVisits: 0, parsed: 0, first: Infinity, last: -Infinity };

  function add(entry: LogEntry): void {
    totals.parsed += 1;
    totals.first = Math.min(totals.first, entry.time.getTime());
    totals.last = Math.max(totals.last, entry.time.getTime());
    const day = entry.time.toISOString().slice(0, 10);
    const crawler = crawlerFor(entry.userAgent);
    if (crawler) {
      totals.crawlerHits += 1;
      const verification = verify(crawler.token, entry.ip);
      const key = `${day}|${crawler.token}|${verification}`;
      const row = days.get(key) ?? emptyDay(day, crawler.token, crawler.operator, verification);
      row.hits += 1;
      if (entry.status >= 500) row.server5xx += 1;
      else if (entry.status >= 400) row.client4xx += 1;
      else if (entry.status >= 300) row.redirect3xx += 1;
      else row.ok2xx += 1;
      days.set(key, row);
      const pathKey = `${crawler.token}|${entry.path}`;
      const path = paths.get(pathKey) ?? {
        crawler: crawler.token,
        path: entry.path,
        hits: 0,
        lastStatus: entry.status,
        lastSeen: entry.time,
      };
      path.hits += 1;
      if (entry.time >= path.lastSeen) Object.assign(path, { lastSeen: entry.time, lastStatus: entry.status });
      paths.set(pathKey, path);
      return;
    }
    const source = aiReferralSource(entry.referrer, entry.userAgent);
    if (source && entry.method === "GET" && entry.status < 400) {
      totals.referralVisits += 1;
      const key = `${day}|${source}|${entry.path}`;
      const row = referrals.get(key) ?? { day, source, path: entry.path, visits: 0 };
      row.visits += 1;
      referrals.set(key, row);
    }
  }

  function result(): Aggregates {
    const byCrawler = new Map<string, CrawlerPath[]>();
    for (const p of paths.values()) byCrawler.set(p.crawler, [...(byCrawler.get(p.crawler) ?? []), p]);
    const crawlerPaths = [...byCrawler.values()].flatMap((list) =>
      list.sort((a, b) => b.hits - a.hits || a.path.localeCompare(b.path)).slice(0, PATHS_PER_CRAWLER),
    );
    return {
      crawlerDays: [...days.values()],
      crawlerPaths,
      referrals: [...referrals.values()],
      crawlerHits: totals.crawlerHits,
      referralVisits: totals.referralVisits,
      parsed: totals.parsed,
      first: totals.parsed ? new Date(totals.first) : null,
      last: totals.parsed ? new Date(totals.last) : null,
    };
  }

  return { add, result };
}

/** Aggregates a list of requests (convenience for small inputs and tests). */
export function aggregateLog(
  entries: Iterable<LogEntry>,
  verify: (crawler: string, ip: string) => Verification,
): Aggregates {
  const aggregator = createAggregator(verify);
  for (const entry of entries) aggregator.add(entry);
  return aggregator.result();
}
