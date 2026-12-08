/**
 * Minimal XML sitemap reading (sitemaps.org protocol). Pure functions: no I/O.
 * Sitemaps are flat and well specified, so <loc>/<lastmod> are read inside each <url> or
 * <sitemap> element instead of pulling in a general XML parser.
 */

export interface SitemapEntry {
  loc: string;
  lastmod: Date | null;
}

export interface ParsedSitemap {
  kind: "urlset" | "index" | "unknown";
  entries: SitemapEntry[];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(value: string): string {
  return value
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => ENTITIES[name] ?? "")
    .trim();
}

function tag(block: string, name: string): string | null {
  const match = new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, "i").exec(block);
  return match?.[1] === undefined ? null : decode(match[1]);
}

function parseDate(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseSitemap(xml: string): ParsedSitemap {
  const kind = /<(?:[\w-]+:)?sitemapindex\b/i.test(xml)
    ? "index"
    : /<(?:[\w-]+:)?urlset\b/i.test(xml)
      ? "urlset"
      : "unknown";
  if (kind === "unknown") return { kind, entries: [] };

  const element = kind === "index" ? "sitemap" : "url";
  const blocks = xml.matchAll(
    new RegExp(`<(?:[\\w-]+:)?${element}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${element}>`, "gi"),
  );
  const entries: SitemapEntry[] = [];
  for (const [, block = ""] of blocks) {
    const loc = tag(block, "loc");
    if (loc && /^https?:\/\//i.test(loc)) entries.push({ loc, lastmod: parseDate(tag(block, "lastmod")) });
  }
  return { kind, entries };
}

/** `Sitemap:` lines from robots.txt (RFC 9309 §2.2.4 leaves them outside groups). */
export function sitemapsFromRobots(robotsTxt: string): string[] {
  const urls = robotsTxt
    .split(/\r?\n/)
    .map((line) => /^\s*sitemap\s*:\s*(\S+)/i.exec(line)?.[1])
    .filter((url): url is string => Boolean(url && /^https?:\/\//i.test(url)));
  return [...new Set(urls)];
}

/** True when the URL is on the brand's domain or one of its subdomains. */
export function isOnSite(url: string, domain: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
    return host === domain || host.endsWith(`.${domain}`);
  } catch {
    return false;
  }
}
