/**
 * URL-based page classification. It reads only the URL (host and path), never the page, so
 * the product labels it as such. Rules run in order; the first match wins.
 */

export const PAGE_TYPES = [
  "homepage",
  "pricing",
  "comparison",
  "alternatives",
  "product",
  "solution",
  "integration",
  "case_study",
  "blog",
  "docs",
  "resource",
  "changelog",
  "company",
  "legal",
  "other",
] as const;
export type PageType = (typeof PAGE_TYPES)[number];

export const PAGE_TYPE_LABELS: Record<PageType, string> = {
  homepage: "Homepage",
  pricing: "Pricing",
  comparison: "Comparison",
  alternatives: "Alternatives",
  product: "Product & features",
  solution: "Solutions & use cases",
  integration: "Integrations",
  case_study: "Customer stories",
  blog: "Blog & articles",
  docs: "Docs & help",
  resource: "Resources",
  changelog: "Changelog",
  company: "Company",
  legal: "Legal",
  other: "Other",
};

const RULES: [Exclude<PageType, "homepage" | "other">, RegExp][] = [
  ["legal", /^\/(legal|privacy|terms|cookie|gdpr|dpa|imprint|impressum)(\/|-|$)/],
  ["pricing", /^\/(pricing|plans|price)(\/|$)/],
  ["comparison", /(^|\/|-)vs(-|\/|$)|^\/(compare|comparison)s?(\/|-|$)/],
  ["alternatives", /(^|\/|-)alternatives?(\/|-|$)/],
  ["changelog", /^\/(changelog|release-notes|whats-new)(\/|$)/],
  ["case_study", /^\/(customers?|case-stud(y|ies)|success-stor(y|ies)|testimonials)(\/|$)/],
  ["integration", /^\/(integrations?|marketplace|apps)(\/|$)/],
  ["docs", /^\/(docs?|documentation|help|support|kb|knowledge-base|api-reference|developers?|guides?)(\/|$)/],
  ["blog", /^\/(blog|articles?|news|insights|posts?|stories|research|engineering)(\/|$)/],
  ["resource", /^\/(resources?|webinars?|ebooks?|whitepapers?|reports?|templates?|events?|academy|learn)(\/|$)/],
  ["solution", /^\/(solutions?|use-cases?|industries|industry|teams?|for)(\/|-|$)/],
  ["product", /^\/(products?|features?|platform|tour|how-it-works)(\/|$)/],
  ["company", /^\/(about|company|careers|jobs|team|contact|press|newsroom|partners?|security|trust)(\/|-|$)/],
];

const SUBDOMAIN_TYPES: Record<string, PageType> = {
  blog: "blog",
  docs: "docs",
  help: "docs",
  support: "docs",
  developer: "docs",
  developers: "docs",
};

// /en/, /en-us/, /de-DE/ … are language prefixes, not sections. Only real language codes count:
// a two-letter section such as /ai or /io is a page.
const LANGUAGES = "en|de|fr|es|it|pt|nl|ja|ko|zh|ru|sv|da|no|nb|fi|pl|tr|cs|id|ar|he|hu|ro|uk|vi|th|el";
const LOCALE_PREFIX = new RegExp(`^/(${LANGUAGES})(-[a-z]{2,4})?(?=/|$)`);

export function classifyPage(url: string, domain: string): PageType {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "other";
  }
  const host = parsed.hostname.toLowerCase();
  const subdomain = host.endsWith(`.${domain}`) ? host.slice(0, -domain.length - 1) : "";
  const subType = SUBDOMAIN_TYPES[subdomain];
  if (subType) return subType;

  const path = decodeSafely(parsed.pathname).toLowerCase().replace(LOCALE_PREFIX, "").replace(/\/+$/, "") || "/";
  if (path === "/" && (subdomain === "" || subdomain === "www")) return "homepage";
  return RULES.find(([, pattern]) => pattern.test(path))?.[0] ?? "other";
}

function decodeSafely(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}
