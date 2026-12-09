import { describe, expect, it } from "vitest";
import { buildResults, paidPlatform } from "./results";

const visit = (channel: string, aiEngine: string | null = null, utmSource: string | null = null) => ({
  channel,
  aiEngine,
  utmSource,
  referrerHost: null,
});
const lead = (channel: string, status = "new", aiEngine: string | null = null, utm: string | null = null) => ({
  channel,
  aiEngine,
  status,
  sessionUtmSource: utm,
  sessionReferrerHost: null,
});

describe("channel results", () => {
  it("matches paid visits to platforms by utm_source or referrer", () => {
    expect(paidPlatform("google", null)).toBe("google_ads");
    expect(paidPlatform("fb", null)).toBe("meta");
    expect(paidPlatform(null, "l.instagram.com")).toBe("meta");
    expect(paidPlatform("LinkedIn", null)).toBe("linkedin");
    expect(paidPlatform("newsletter-partner", null)).toBeNull();
  });

  it("counts visits and leads per source and computes cost per lead only from known spend", () => {
    const { rows, totals } = buildResults({
      visits: [visit("ai", "ChatGPT"), visit("ai", "ChatGPT"), visit("paid", null, "facebook"), visit("search")],
      leads: [
        lead("ai", "won", "ChatGPT"),
        lead("ai", "spam", "ChatGPT"),
        lead("paid", "qualified", null, "fb"),
        lead("paid", "new", null, "facebook"),
        lead("search"),
      ],
      spend: [
        { platform: "meta", currency: "INR", costMicros: 9_000_000_000n },
        { platform: "google_ads", currency: "USD", costMicros: 50_000_000n },
        { platform: "google_ads", currency: "INR", costMicros: 1_000_000n },
      ],
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(by["ai:ChatGPT"]).toMatchObject({ visits: 2, leads: 1, won: 1, costPerLeadMicros: null, spend: {} });
    expect(by["paid:meta"]).toMatchObject({
      visits: 1,
      leads: 2,
      qualified: 1,
      currency: "INR",
      costPerLeadMicros: 4_500_000_000n,
      costPerWonMicros: null,
    });
    // Two currencies: never blended, so no cost per lead.
    expect(by["paid:google_ads"]).toMatchObject({ leads: 0, currency: null, costPerLeadMicros: null });
    expect(rows.map((r) => r.group)).toEqual(["ai", "paid", "paid", "organic"]);
    expect(totals).toEqual({ visits: 4, leads: 4, aiLeads: 1, orders: 0, aiOrders: 0, revenue: {}, aiRevenue: {} });
  });
});
