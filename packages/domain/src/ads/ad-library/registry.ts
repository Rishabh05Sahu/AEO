import { safeFetch } from "@acknowleg/http";
import type { CmsHttp } from "../../content/cms/cms-http";
import { DEFAULT_META_GRAPH_VERSION, MetaAdLibrary } from "./meta-ad-library";
import type { AdLibrary, AdLibraryResult, AdLibrarySearch, LibraryAd } from "./types";

const transport: CmsHttp = async (request) => {
  const result = await safeFetch(request.url, {
    method: request.method,
    headers: request.headers,
    timeoutMs: 20_000,
    maxBytes: 5_000_000,
    maxRedirects: 0,
    userAgent: "Acknowleg/0.1 (+competitor-ad-research)",
  });
  return { status: result.status, body: Buffer.from(result.body).toString("utf8") };
};

/** Synthetic ads for tests and labelled demos: two per page id, one still running. */
export class FixtureAdLibrary implements AdLibrary {
  readonly label = "Fixture (test data)";
  readonly kind = "fixture" as const;

  constructor(private readonly respond?: (request: AdLibrarySearch) => LibraryAd[]) {}

  search(request: AdLibrarySearch): Promise<AdLibraryResult> {
    const ads =
      this.respond?.(request) ??
      request.pageIds.flatMap((pageId, i) => [
        {
          externalId: `fixture-${pageId}-1`,
          pageId,
          pageName: `Synthetic page ${i + 1}`,
          bodies: ["Synthetic test ad: start your free trial today."],
          titles: ["Synthetic headline"],
          descriptions: [],
          captions: ["example.com"],
          snapshotUrl: null,
          publisherPlatforms: ["facebook", "instagram"],
          languages: ["en"],
          deliveryStart: new Date(Date.now() - 45 * 86_400_000),
          deliveryStop: null,
        },
        {
          externalId: `fixture-${pageId}-2`,
          pageId,
          pageName: `Synthetic page ${i + 1}`,
          bodies: ["Synthetic test ad that has ended."],
          titles: [],
          descriptions: [],
          captions: [],
          snapshotUrl: null,
          publisherPlatforms: ["facebook"],
          languages: ["en"],
          deliveryStart: new Date(Date.now() - 20 * 86_400_000),
          deliveryStop: new Date(Date.now() - 5 * 86_400_000),
        },
      ]);
    return Promise.resolve({ ads: ads.slice(0, request.limit), rawPages: [JSON.stringify({ fixture: true, ads })] });
  }
}

let override: AdLibrary | null | undefined;

/** Test hook: replace the ad library (null = none configured). */
export function setAdLibraryOverride(library: AdLibrary | null | undefined): void {
  override = library;
}

/**
 * The ad library collecting competitor ads, or null when none is configured. The Meta token is
 * a platform credential (our app, our verified identity) because the data is public.
 */
export function getAdLibrary(): AdLibrary | null {
  if (override !== undefined) return override;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureAdLibrary();
  const accessToken = process.env.META_AD_LIBRARY_ACCESS_TOKEN?.trim();
  if (!accessToken) return null;
  return new MetaAdLibrary({
    accessToken,
    version: process.env.META_GRAPH_VERSION?.trim() || DEFAULT_META_GRAPH_VERSION,
    http: transport,
  });
}
