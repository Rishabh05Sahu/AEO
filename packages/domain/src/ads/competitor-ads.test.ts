import type { DraftAdVariant } from "@acknowleg/answer-engines";
import { describe, expect, it } from "vitest";
import type { CmsRequest } from "../content/cms/cms-http";
import { classifyMetaError, MetaAdLibrary, normalizeMetaAd, redactTokens } from "./ad-library/meta-ad-library";
import { competitorAdInsights, type InsightAd } from "./competitor-ad-insights";
import { adSourceInputSchema, parsePageId, sniffImageType } from "./competitor-ads.schema";
import { libraryLinks } from "./library-links";
import { sharesRun, verifyAdCreative } from "./verify-ad-creative";

const DAY = 86_400_000;

describe("competitor ad source input", () => {
  it("reads page ids from the id, an Ad Library link or a profile link", () => {
    expect(parsePageId("123456789")).toBe("123456789");
    expect(
      parsePageId(
        "https://www.facebook.com/ads/library/?active_status=all&view_all_page_id=98765432101&search_type=page",
      ),
    ).toBe("98765432101");
    expect(parsePageId("https://www.facebook.com/profile.php?id=100064123456789")).toBe("100064123456789");
    expect(parsePageId("https://www.facebook.com/acme")).toBeNull();
  });

  it("refuses vanity URLs and non EU/UK countries", () => {
    expect(adSourceInputSchema.safeParse({ pageIds: "facebook.com/acme", countries: ["GB"] }).success).toBe(false);
    expect(adSourceInputSchema.safeParse({ pageIds: "123456", countries: ["US"] }).success).toBe(false);
    expect(adSourceInputSchema.parse({ pageIds: "123456, 123456 654321", countries: ["DE", "GB", "DE"] })).toEqual({
      pageIds: ["123456", "654321"],
      countries: ["DE", "GB"],
    });
  });

  it("recognises images by their bytes, not their names", () => {
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });
});

describe("library links", () => {
  it("searches by page id when known, otherwise by name, and never fetches", () => {
    const byPage = libraryLinks({ name: "Acme", domain: "acme.com", pageIds: ["123"], country: "in" });
    expect(byPage.map((l) => l.platform)).toEqual(["meta", "google", "linkedin"]);
    expect(byPage[0]!.url).toContain("view_all_page_id=123");
    expect(byPage[0]!.url).toContain("country=IN");
    expect(byPage[1]!.url).toBe("https://adstransparency.google.com/?region=IN&domain=acme.com");
    const byName = libraryLinks({ name: "Acme & Co", domain: null, pageIds: [], country: "ALL" });
    expect(byName[0]!.url).toContain("q=Acme+%26+Co");
    expect(byName[1]!.url).toBe("https://adstransparency.google.com/?region=anywhere");
  });
});

describe("competitor ad insights (competitor-ads-v1)", () => {
  const now = new Date("2026-12-04T12:00:00Z");
  const ad = (id: string, over: Partial<InsightAd>): InsightAd => ({
    id,
    source: "meta_ad_library_api",
    platform: "meta",
    titles: [],
    captions: [],
    linkUrl: null,
    publisherPlatforms: [],
    languages: [],
    deliveryStart: null,
    deliveryStop: null,
    firstSeenAt: now,
    ...over,
  });

  it("counts active, new and long-running ads with the ads they count", () => {
    const insights = competitorAdInsights(
      [
        ad("old-running", {
          deliveryStart: new Date(now.getTime() - 60 * DAY),
          captions: ["acme.com"],
          titles: ["Try Acme"],
        }),
        ad("new-running", {
          deliveryStart: new Date(now.getTime() - 3 * DAY),
          captions: ["www.acme.com"],
          titles: ["Try Acme"],
        }),
        ad("ended", { deliveryStart: new Date(now.getTime() - 40 * DAY), deliveryStop: new Date(now.getTime() - DAY) }),
        ad("saved", {
          source: "manual",
          firstSeenAt: new Date(now.getTime() - 2 * DAY),
          linkUrl: "https://shop.acme.com/x",
        }),
      ],
      now,
    );
    expect(insights.total).toBe(4);
    expect(insights.active.sort()).toEqual(["new-running", "old-running"]);
    expect(insights.new7.sort()).toEqual(["new-running", "saved"]);
    expect(insights.longRunning).toEqual([{ id: "old-running", days: 60 }]);
    expect(insights.landingDomains[0]).toEqual({ value: "acme.com", count: 2, adIds: ["old-running", "new-running"] });
    expect(insights.headlines[0]).toMatchObject({ value: "Try Acme", count: 2 });
  });
});

describe("Meta Ad Library client", () => {
  const page = (ids: string[], after?: string) =>
    JSON.stringify({
      data: ids.map((id) => ({
        id,
        page_id: "123",
        page_name: "Acme",
        ad_creative_bodies: ["Body ", ""],
        ad_creative_link_titles: ["Title"],
        ad_delivery_start_time: "2026-11-01",
        publisher_platforms: ["FACEBOOK", "INSTAGRAM"],
        ad_snapshot_url: `https://www.facebook.com/ads/archive/render_ad/?id=${id}&access_token=SECRET123`,
      })),
      paging: after
        ? {
            cursors: { after },
            next: `https://graph.facebook.com/v24.0/ads_archive?access_token=SECRET123&after=${after}`,
          }
        : undefined,
    });

  it("pages by cursor, normalizes ads, and never keeps the token", async () => {
    const requests: CmsRequest[] = [];
    const library = new MetaAdLibrary({
      accessToken: "SECRET123",
      version: "v24.0",
      http: (request) => {
        requests.push(request);
        const after = new URL(request.url).searchParams.get("after");
        return Promise.resolve({ status: 200, body: after ? page(["3"]) : page(["1", "2"], "CURSOR") });
      },
    });
    const result = await library.search({ pageIds: ["123"], countries: ["GB"], limit: 200 });
    expect(result.ads.map((a) => a.externalId)).toEqual(["1", "2", "3"]);
    expect(result.ads[0]).toMatchObject({
      bodies: ["Body"],
      publisherPlatforms: ["facebook", "instagram"],
      snapshotUrl: "https://www.facebook.com/ads/library/?id=1",
    });
    expect(requests).toHaveLength(2);
    for (const r of requests) {
      const url = new URL(r.url);
      expect(url.host).toBe("graph.facebook.com");
      expect(url.searchParams.get("access_token")).toBeNull();
      expect(url.searchParams.get("ad_type")).toBe("ALL");
      expect(url.searchParams.get("ad_reached_countries")).toBe('["GB"]');
      expect(r.headers.authorization).toBe("Bearer SECRET123");
    }
    expect(result.rawPages.join("")).not.toContain("SECRET123");
    expect(JSON.stringify(result.ads)).not.toContain("SECRET123");
  });

  it("stops at the limit", async () => {
    const library = new MetaAdLibrary({
      accessToken: "t",
      version: "v24.0",
      http: () => Promise.resolve({ status: 200, body: page(["1", "2", "3"], "MORE") }),
    });
    const result = await library.search({ pageIds: ["1"], countries: ["DE"], limit: 2 });
    expect(result.ads).toHaveLength(2);
  });

  it("classifies expired tokens and rate limits; only transient errors retry", () => {
    const expired = classifyMetaError(400, JSON.stringify({ error: { message: "Session has expired", code: 190 } }));
    expect(expired.kind).toBe("auth");
    expect(expired.retryable).toBe(false);
    expect(classifyMetaError(400, JSON.stringify({ error: { message: "Too many calls", code: 613 } })).retryable).toBe(
      true,
    );
    expect(classifyMetaError(503, "oops").kind).toBe("unavailable");
    expect(classifyMetaError(400, JSON.stringify({ error: { message: "bad", code: 100 } })).kind).toBe(
      "invalid_request",
    );
  });

  it("redacts tokens and skips malformed items", () => {
    expect(redactTokens('{"u":"x?access_token=abc.def&b=1"}')).toBe('{"u":"x?access_token=REDACTED&b=1"}');
    expect(normalizeMetaAd({ page_name: "no id" })).toBeNull();
  });
});

describe("ad creative verification", () => {
  const evidence = [
    { id: "C1", text: "Acme states: plans start at $49 per month" },
    { id: "C2", text: "Acme states: used by 1,200 teams" },
  ];
  const meta = (over: Partial<DraftAdVariant>): DraftAdVariant => ({
    angle: "Price",
    primaryText: "Plans from $49 a month.",
    headlines: ["Analytics for teams"],
    descriptions: [],
    cta: "LEARN_MORE",
    cites: ["C1"],
    ...over,
  });

  it("keeps Meta copy within limits, flags unsupported numbers, risky words and long text", () => {
    const { variants, dropped } = verifyAdCreative(
      "meta",
      evidence,
      [],
      [
        meta({}),
        meta({ angle: "Proof", primaryText: "The best tool, used by 5,000 teams.", cites: ["C2"] }),
        meta({ angle: "Long", primaryText: `${"Long text ".repeat(20)}end.`, cites: [] }),
        meta({ angle: "Too long headline", headlines: ["x".repeat(41)] }),
        meta({ angle: "No headline", headlines: [] }),
        meta({ angle: "Bad CTA", primaryText: "Different text.", cta: "click here" }),
      ],
    );
    expect(dropped.over_limit).toBe(1);
    expect(dropped.missing_fields).toBe(1);
    expect(variants.map((v) => v.angle)).toEqual(["Price", "Proof", "Long", "Bad CTA"]);
    expect(variants[0]!.flags).toEqual([]);
    expect(variants[1]!.flags.map((f) => f.kind)).toEqual(["unsupported_number", "policy_risk"]);
    expect(variants[1]!.flags[0]!.message).toContain("5000");
    expect(variants[2]!.flags.map((f) => f.kind)).toEqual(["long_text"]);
    expect(variants[3]!.cta).toBe("LEARN_MORE");
    expect(variants[3]!.flags.map((f) => f.kind)).toEqual(["cta_replaced"]);
  });

  it("removes over-limit RSA lines and drops a set left under the minimum", () => {
    const { variants, dropped, linesRemoved } = verifyAdCreative(
      "google_rsa",
      evidence,
      [],
      [
        {
          angle: "RSA",
          primaryText: "",
          headlines: ["Analytics for teams", "Start at $49", "x".repeat(31), "Analytics for teams", "Try it today"],
          descriptions: ["Plans start at $49 per month.", "Used by 1,200 teams."],
          cta: "",
          cites: ["C1", "C2"],
        },
        {
          angle: "Short",
          primaryText: "",
          headlines: ["One", "y".repeat(40)],
          descriptions: ["d1", "d2"],
          cta: "",
          cites: [],
        },
      ],
    );
    expect(linesRemoved).toBe(2); // one from each set
    expect(dropped.missing_fields).toBe(1);
    expect(variants).toHaveLength(1);
    expect(variants[0]!.fields).toEqual({
      platform: "google_rsa",
      headlines: ["Analytics for teams", "Start at $49", "Try it today"],
      descriptions: ["Plans start at $49 per month.", "Used by 1,200 teams."],
    });
    expect(variants[0]!.cta).toBeNull();
    expect(variants[0]!.flags).toEqual([]);
  });

  it("drops a variant that copies a run of six words from a competitor ad", () => {
    const competitor = "The fastest way to understand your customers, in one dashboard.";
    expect(sharesRun("Now: the fastest way to understand your customers.", competitor)).toBe(true);
    expect(sharesRun("Understand customers fast.", competitor)).toBe(false);
    const { variants, dropped } = verifyAdCreative(
      "linkedin",
      evidence,
      [competitor],
      [
        meta({ primaryText: "The fastest way to understand your customers, today.", cta: "REQUEST_DEMO" }),
        meta({ primaryText: "See every customer signal in one place.", cta: "REQUEST_DEMO" }),
      ],
    );
    expect(dropped.copies_competitor).toBe(1);
    expect(variants).toHaveLength(1);
    expect(variants[0]!.cta).toBe("REQUEST_DEMO");
  });
});
