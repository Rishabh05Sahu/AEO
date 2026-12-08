import { gunzipSync } from "node:zlib";
import { isOnSite, parseSitemap, sitemapsFromRobots, type ParsedSitemap } from "./sitemap";

/** Hard limits so one brand cannot make a run unbounded. */
export const CRAWL_LIMITS = { maxFiles: 25, maxPages: 5_000, maxFileBytes: 10_000_000 } as const;

export interface FetchedFile {
  status: number;
  finalUrl: string;
  body: Uint8Array;
}
export type FileFetcher = (url: string) => Promise<FetchedFile>;

export interface SitemapFileReport {
  url: string;
  status: number | null;
  kind: ParsedSitemap["kind"] | "error";
  urls: number;
  error: string | null;
}

export interface CrawlResult {
  /** Robots.txt said nothing, so /sitemap.xml was tried. */
  usedDefaultLocation: boolean;
  files: SitemapFileReport[];
  /** Fetched sitemap text, in file order, for raw storage. */
  bodies: { url: string; text: string }[];
  pages: Map<string, Date | null>;
  offSite: number;
  truncated: boolean;
}

const GZIP_MAGIC = [0x1f, 0x8b];

function decodeBody(body: Uint8Array): string {
  const gzipped = body[0] === GZIP_MAGIC[0] && body[1] === GZIP_MAGIC[1];
  const bytes = gzipped ? gunzipSync(body, { maxOutputLength: CRAWL_LIMITS.maxFileBytes * 2 }) : body;
  return new TextDecoder().decode(bytes);
}

function withoutFragment(url: string): string {
  const index = url.indexOf("#");
  return index === -1 ? url : url.slice(0, index);
}

/**
 * Finds a domain's sitemaps (robots.txt `Sitemap:` lines, else /sitemap.xml), follows sitemap
 * indexes on the same site and collects page URLs on the domain. Only sitemap files are
 * fetched, never the pages themselves.
 */
export async function crawlSitemaps(domain: string, fetchFile: FileFetcher): Promise<CrawlResult> {
  const result: CrawlResult = {
    usedDefaultLocation: false,
    files: [],
    bodies: [],
    pages: new Map(),
    offSite: 0,
    truncated: false,
  };

  let queue: string[] = [];
  try {
    const robots = await fetchFile(`https://${domain}/robots.txt`);
    if (robots.status === 200) queue = sitemapsFromRobots(new TextDecoder().decode(robots.body));
  } catch {
    // No usable robots.txt: fall back to the default location below.
  }
  if (queue.length === 0) {
    result.usedDefaultLocation = true;
    queue = [`https://${domain}/sitemap.xml`];
  }

  const visited = new Set<string>();
  while (queue.length > 0) {
    const url = queue.shift()!;
    if (visited.has(url)) continue;
    if (visited.size >= CRAWL_LIMITS.maxFiles) {
      result.truncated = true;
      break;
    }
    visited.add(url);

    const report: SitemapFileReport = { url, status: null, kind: "error", urls: 0, error: null };
    result.files.push(report);
    try {
      const file = await fetchFile(url);
      report.status = file.status;
      if (file.status !== 200) {
        report.error = `HTTP ${file.status}`;
        continue;
      }
      const text = decodeBody(file.body);
      result.bodies.push({ url, text });
      const parsed = parseSitemap(text);
      report.kind = parsed.kind;
      report.urls = parsed.entries.length;
      if (parsed.kind === "index") {
        queue.push(...parsed.entries.map((e) => withoutFragment(e.loc)).filter((loc) => isOnSite(loc, domain)));
      } else if (parsed.kind === "urlset") {
        addPages(result, domain, parsed);
      } else {
        report.error = "Not a sitemap";
      }
    } catch (error) {
      report.error = error instanceof Error ? error.message : String(error);
    }
  }
  return result;
}

function addPages(result: CrawlResult, domain: string, parsed: ParsedSitemap): void {
  for (const entry of parsed.entries) {
    if (!isOnSite(entry.loc, domain)) {
      result.offSite += 1;
      continue;
    }
    const url = withoutFragment(entry.loc);
    if (!result.pages.has(url) && result.pages.size >= CRAWL_LIMITS.maxPages) {
      result.truncated = true;
      return;
    }
    result.pages.set(url, entry.lastmod);
  }
}
