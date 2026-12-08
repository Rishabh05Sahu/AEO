import { safeFetch } from "@acknowleg/http";
import { evaluateRobots, parseRobots } from "../../crawler-access/robots";
import type { FetchedFile, FileFetcher } from "../../website/crawl-sitemaps";
import { getWebsiteFetcherOverride } from "../../website/fetcher-override";
import { ROBOTS_TOKEN } from "./watched-page.schema";

const MAX_PAGE_BYTES = 10_000_000;

const defaultFetcher: FileFetcher = (url) => safeFetch(url, { maxBytes: MAX_PAGE_BYTES, timeoutMs: 20_000 });

export type PageFetch = { ok: true; finalUrl: string; html: string } | { ok: false; blocked: boolean; status: string };

async function attempt(fetchFile: FileFetcher, url: string): Promise<FetchedFile | string> {
  try {
    return await fetchFile(url);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Reads a public page only if its robots.txt allows our crawler (RFC 9309: a missing robots.txt
 * allows everything; an unreachable one, or a 5xx, means "do not crawl").
 * Runs in the workers only: it imports the SSRF-safe fetcher.
 */
export async function fetchAllowedPage(url: string): Promise<PageFetch> {
  const fetchFile = getWebsiteFetcherOverride() ?? defaultFetcher;
  const target = new URL(url);

  const robots = await attempt(fetchFile, `${target.origin}/robots.txt`);
  if (typeof robots === "string")
    return { ok: false, blocked: true, status: `robots.txt unreachable (${robots}); not checked` };
  if (robots.status >= 500) {
    return { ok: false, blocked: true, status: `robots.txt returned HTTP ${robots.status}; not checked` };
  }
  if (robots.status === 200) {
    const groups = parseRobots(new TextDecoder().decode(robots.body));
    const decision = evaluateRobots(groups, ROBOTS_TOKEN, `${target.pathname}${target.search}`);
    if (!decision.allowed) return { ok: false, blocked: true, status: `Blocked by robots.txt (${decision.rule})` };
  }

  const page = await attempt(fetchFile, url);
  if (typeof page === "string") return { ok: false, blocked: false, status: `Fetch failed: ${page}` };
  if (page.status !== 200) return { ok: false, blocked: false, status: `HTTP ${page.status}` };
  const html = new TextDecoder().decode(page.body);
  if (!/<(?:html|body|div|p|h1|title)\b/i.test(html.slice(0, 20_000))) {
    return { ok: false, blocked: false, status: "Not an HTML page" };
  }
  return { ok: true, finalUrl: page.finalUrl, html };
}
