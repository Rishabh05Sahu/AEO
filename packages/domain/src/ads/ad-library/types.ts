/** One ad as returned by an ad library, normalized. Text arrays hold the ad's creative variants. */
export interface LibraryAd {
  externalId: string;
  pageId: string | null;
  pageName: string | null;
  bodies: string[];
  titles: string[];
  descriptions: string[];
  captions: string[];
  /** The library's public page for this ad (never a URL carrying an access token). */
  snapshotUrl: string | null;
  publisherPlatforms: string[];
  languages: string[];
  deliveryStart: Date | null;
  deliveryStop: Date | null;
}

export interface AdLibrarySearch {
  pageIds: string[];
  /** ISO codes of the countries the ads were delivered to. */
  countries: string[];
  /** Stop after this many ads. */
  limit: number;
}

export interface AdLibraryResult {
  ads: LibraryAd[];
  /** Each response body as received, with access tokens redacted; stored as provenance. */
  rawPages: string[];
}

export type AdLibraryErrorKind = "auth" | "rate_limited" | "unavailable" | "invalid_request" | "invalid_response";

const RETRYABLE: ReadonlySet<AdLibraryErrorKind> = new Set(["rate_limited", "unavailable"]);

/** Classified ad library failure. An expired token or a bad request is never retried. */
export class AdLibraryError extends Error {
  override readonly name = "AdLibraryError";
  constructor(
    readonly kind: AdLibraryErrorKind,
    message: string,
  ) {
    super(message);
  }

  get retryable(): boolean {
    return RETRYABLE.has(this.kind);
  }
}

/** A source of competitor ads through an official API. */
export interface AdLibrary {
  /** Shown in the product, e.g. "Meta Ad Library". */
  readonly label: string;
  /** "fixture" for synthetic test data, otherwise the platform. */
  readonly kind: "meta" | "fixture";
  search(request: AdLibrarySearch): Promise<AdLibraryResult>;
}
