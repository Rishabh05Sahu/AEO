import { z } from "zod";
import type { CmsHttp } from "../../content/cms/cms-http";
import { AdLibraryError, type AdLibrary, type AdLibraryResult, type AdLibrarySearch, type LibraryAd } from "./types";

/** Graph API version; override with META_GRAPH_VERSION when Meta retires it. */
export const DEFAULT_META_GRAPH_VERSION = "v24.0";
const PAGE_SIZE = 100;

/**
 * Fields requested from `ads_archive`. Spend and impressions exist only for political ads, so they
 * are not asked for.
 */
export const META_AD_FIELDS = [
  "id",
  "page_id",
  "page_name",
  "ad_creative_bodies",
  "ad_creative_link_titles",
  "ad_creative_link_descriptions",
  "ad_creative_link_captions",
  "ad_delivery_start_time",
  "ad_delivery_stop_time",
  "publisher_platforms",
  "languages",
] as const;

const strings = z
  .array(z.string())
  .nullish()
  .transform((v) => (v ?? []).map((s) => s.trim()).filter(Boolean));

const adSchema = z.object({
  id: z.string().min(1),
  page_id: z.string().nullish(),
  page_name: z.string().nullish(),
  ad_creative_bodies: strings,
  ad_creative_link_titles: strings,
  ad_creative_link_descriptions: strings,
  ad_creative_link_captions: strings,
  ad_delivery_start_time: z.string().nullish(),
  ad_delivery_stop_time: z.string().nullish(),
  publisher_platforms: strings,
  languages: strings,
});

const pageSchema = z.object({
  data: z.array(z.unknown()),
  paging: z
    .object({ cursors: z.object({ after: z.string().optional() }).optional(), next: z.string().optional() })
    .optional(),
});

const errorSchema = z.object({
  error: z.object({ message: z.string(), code: z.number().optional(), error_subcode: z.number().optional() }),
});

/** Removes access tokens from any text (Meta echoes the token inside snapshot and paging URLs). */
export function redactTokens(text: string): string {
  return text.replace(/access_token=[^&"'\s\\]+/g, "access_token=REDACTED");
}

const date = (value: string | null | undefined) => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/** Normalizes one `ads_archive` item; items that do not match are skipped by the caller. */
export function normalizeMetaAd(item: unknown): LibraryAd | null {
  const parsed = adSchema.safeParse(item);
  if (!parsed.success) return null;
  const ad = parsed.data;
  return {
    externalId: ad.id,
    pageId: ad.page_id ?? null,
    pageName: ad.page_name ?? null,
    bodies: ad.ad_creative_bodies,
    titles: ad.ad_creative_link_titles,
    descriptions: ad.ad_creative_link_descriptions,
    captions: ad.ad_creative_link_captions,
    // The public Ad Library page, not ad_snapshot_url (which carries the access token).
    snapshotUrl: `https://www.facebook.com/ads/library/?id=${encodeURIComponent(ad.id)}`,
    publisherPlatforms: ad.publisher_platforms.map((p) => p.toLowerCase()),
    languages: ad.languages,
    deliveryStart: date(ad.ad_delivery_start_time),
    deliveryStop: date(ad.ad_delivery_stop_time),
  };
}

/** Maps a Graph API error to a kind: 190 expired/invalid token, 4/17/32/613 rate limits. */
export function classifyMetaError(status: number, body: string): AdLibraryError {
  let parsed: z.infer<typeof errorSchema> | null = null;
  try {
    const json = errorSchema.safeParse(JSON.parse(body));
    if (json.success) parsed = json.data;
  } catch {
    // Not JSON; classified by status below.
  }
  const code = parsed?.error.code;
  const message = redactTokens(parsed?.error.message ?? `Meta returned HTTP ${status}`).slice(0, 300);
  if (code === 190 || code === 102 || code === 10 || code === 200 || status === 401 || status === 403)
    return new AdLibraryError("auth", `Meta rejected the access token or permission: ${message}`);
  if (code === 4 || code === 17 || code === 32 || code === 613 || status === 429)
    return new AdLibraryError("rate_limited", `Meta rate limit: ${message}`);
  if (status >= 500) return new AdLibraryError("unavailable", `Meta is unavailable: ${message}`);
  return new AdLibraryError("invalid_request", message);
}

/**
 * Meta's official Ad Library API (`ads_archive`). Commercial ads are returned only when they were
 * delivered to the EU or the UK; elsewhere only political and issue ads are archived.
 */
export class MetaAdLibrary implements AdLibrary {
  readonly label = "Meta Ad Library";
  readonly kind = "meta" as const;

  constructor(private readonly options: { accessToken: string; version: string; http: CmsHttp }) {}

  private url(request: AdLibrarySearch, after: string | undefined) {
    const params = new URLSearchParams({
      ad_type: "ALL",
      ad_active_status: "ALL",
      ad_reached_countries: JSON.stringify(request.countries),
      search_page_ids: JSON.stringify(request.pageIds),
      fields: META_AD_FIELDS.join(","),
      limit: String(Math.min(PAGE_SIZE, request.limit)),
    });
    if (after) params.set("after", after);
    return `https://graph.facebook.com/${this.options.version}/ads_archive?${params.toString()}`;
  }

  async search(request: AdLibrarySearch): Promise<AdLibraryResult> {
    if (request.pageIds.length === 0 || request.countries.length === 0)
      throw new AdLibraryError("invalid_request", "Add at least one Facebook page and one EU or UK country");
    const ads: LibraryAd[] = [];
    const rawPages: string[] = [];
    let after: string | undefined;
    // Paging URLs are rebuilt from the cursor; Meta's own `next` link is never followed.
    for (let page = 0; page < Math.ceil(request.limit / PAGE_SIZE) + 1; page++) {
      let response;
      try {
        response = await this.options.http({
          url: this.url(request, after),
          method: "GET",
          headers: { authorization: `Bearer ${this.options.accessToken}`, accept: "application/json" },
        });
      } catch (error) {
        throw new AdLibraryError("unavailable", `Could not reach Meta: ${(error as Error).message}`);
      }
      if (response.status !== 200) throw classifyMetaError(response.status, response.body);
      rawPages.push(redactTokens(response.body));
      let json: unknown;
      try {
        json = JSON.parse(response.body);
      } catch {
        throw new AdLibraryError("invalid_response", "Meta returned a response that is not JSON");
      }
      const parsed = pageSchema.safeParse(json);
      if (!parsed.success) throw new AdLibraryError("invalid_response", "Meta returned an unexpected response");
      for (const item of parsed.data.data) {
        const ad = normalizeMetaAd(item);
        if (ad) ads.push(ad);
        if (ads.length >= request.limit) return { ads, rawPages };
      }
      after = parsed.data.paging?.next ? parsed.data.paging.cursors?.after : undefined;
      if (!after) break;
    }
    return { ads, rawPages };
  }
}
