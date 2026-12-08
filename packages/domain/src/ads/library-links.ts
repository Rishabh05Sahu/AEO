/** A link to a public ad library search. The product never fetches these pages. */
export interface LibraryLink {
  platform: "meta" | "google" | "linkedin";
  label: string;
  url: string;
}

/**
 * Search links for a competitor in each public ad library, for markets the APIs do not cover
 * (e.g. the US or India). Built from the competitor's name, domain and known Facebook page ids.
 */
export function libraryLinks(input: {
  name: string;
  domain: string | null;
  pageIds: string[];
  /** ISO country code; "ALL" for every country where the library allows it. */
  country: string;
}): LibraryLink[] {
  const country = input.country.toUpperCase();
  const meta = new URLSearchParams({
    active_status: "active",
    ad_type: "all",
    country: country === "ALL" ? "ALL" : country,
    media_type: "all",
  });
  if (input.pageIds[0]) {
    meta.set("view_all_page_id", input.pageIds[0]);
    meta.set("search_type", "page");
  } else {
    meta.set("q", input.name);
    meta.set("search_type", "keyword_unordered");
  }
  const links: LibraryLink[] = [
    { platform: "meta", label: "Meta Ad Library", url: `https://www.facebook.com/ads/library/?${meta.toString()}` },
  ];
  const google = new URLSearchParams({ region: country === "ALL" ? "anywhere" : country });
  if (input.domain) google.set("domain", input.domain);
  links.push({
    platform: "google",
    label: "Google Ads Transparency Center",
    url: `https://adstransparency.google.com/?${google.toString()}`,
  });
  links.push({
    platform: "linkedin",
    label: "LinkedIn Ad Library",
    url: `https://www.linkedin.com/ad-library/search?${new URLSearchParams({ accountOwner: input.name }).toString()}`,
  });
  return links;
}
