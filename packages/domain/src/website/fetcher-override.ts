import type { FileFetcher } from "./crawl-sitemaps";

let fetcherOverride: FileFetcher | undefined;

/** Test hook: serve sitemap files without network access. Kept apart from the worker handler. */
export function setWebsiteFetcherOverride(fetcher: FileFetcher | undefined): void {
  fetcherOverride = fetcher;
}

export function getWebsiteFetcherOverride(): FileFetcher | undefined {
  return fetcherOverride;
}
