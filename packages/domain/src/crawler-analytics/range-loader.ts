import { safeFetch } from "@acknowleg/http";
import type { FileFetcher } from "../website/crawl-sitemaps";
import { getWebsiteFetcherOverride } from "../website/fetcher-override";
import type { Verification } from "./aggregate";
import { inRanges, parseRangeFile, RANGE_SOURCES, type Cidr } from "./ip-ranges";

const CACHE_MS = 24 * 3_600_000;
const cache = new Map<string, { at: number; ranges: Cidr[] | null }>();

const defaultFetcher: FileFetcher = (url) => safeFetch(url, { maxBytes: 2_000_000, timeoutMs: 15_000 });

/** Ranges for a crawler token: [] when none are published, null when the file could not be read. */
async function rangesFor(token: string): Promise<Cidr[] | null | undefined> {
  const url = RANGE_SOURCES[token];
  if (!url) return undefined;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.ranges;
  let ranges: Cidr[] | null = null;
  try {
    const file = await (getWebsiteFetcherOverride() ?? defaultFetcher)(url);
    if (file.status === 200) {
      const parsed = parseRangeFile(JSON.parse(new TextDecoder().decode(file.body)));
      ranges = parsed.length ? parsed : null;
    }
  } catch {
    ranges = null;
  }
  cache.set(url, { at: Date.now(), ranges });
  return ranges;
}

/** Test hook: forget cached range files. */
export function clearRangeCache(): void {
  cache.clear();
}

/**
 * Loads the published ranges for the given crawler tokens and returns a verifier. Runs in the
 * workers only (it imports the SSRF-safe fetcher).
 */
export async function loadVerifier(tokens: Iterable<string>): Promise<(crawler: string, ip: string) => Verification> {
  const loaded = new Map<string, Cidr[] | null | undefined>();
  for (const token of new Set(tokens)) loaded.set(token, await rangesFor(token));
  return (crawler, ip) => {
    const ranges = loaded.get(crawler);
    if (ranges === undefined) return "no_published_ranges";
    if (ranges === null) return "ranges_unavailable";
    return inRanges(ip, ranges) ? "verified" : "not_in_ranges";
  };
}
