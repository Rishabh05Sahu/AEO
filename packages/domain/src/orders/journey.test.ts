import { describe, expect, it } from "vitest";
import { buildResults } from "../results/results";
import { moneyToMicros, orderSource } from "./journey";

const hosts = ["snitch-demo.myshopify.com", "snitch.com"];

describe("order source from Shopify's customer journey", () => {
  it("credits ChatGPT, keeps ChatGPT Ads apart, and records the first touch", () => {
    expect(
      orderSource(
        { lastVisit: { landingPage: "https://snitch.com/products/tee", referrerUrl: "https://chatgpt.com/" } },
        hosts,
      ),
    ).toMatchObject({ channel: "ai", aiEngine: "ChatGPT", landingPath: "/products/tee", journeyKnown: true });

    expect(
      orderSource(
        {
          firstVisit: { landingPage: "https://snitch.com/", referrerUrl: "https://chatgpt.com/" },
          lastVisit: {
            landingPage: "https://snitch.com/collections/tees",
            utmParameters: { source: "chatgpt", medium: "cpc", campaign: "winter" },
          },
        },
        hosts,
      ),
    ).toMatchObject({
      channel: "ai",
      aiEngine: "ChatGPT Ads",
      firstChannel: "ai",
      firstAiEngine: "ChatGPT",
      utmCampaign: "winter",
    });
  });

  it("treats the store's own hosts as navigation, and a missing journey as unknown", () => {
    expect(
      orderSource({ lastVisit: { landingPage: "/cart", referrerUrl: "https://snitch.com/products/tee" } }, hosts),
    ).toMatchObject({ channel: "direct", journeyKnown: true });
    expect(orderSource(null, hosts)).toMatchObject({ channel: "unknown", journeyKnown: false, firstChannel: null });
  });

  it("converts money exactly", () => {
    expect(moneyToMicros("1499.00")).toBe(1_499_000_000n);
    expect(moneyToMicros("0.5")).toBe(500_000n);
    expect(() => moneyToMicros("12,00")).toThrow();
  });

  it("adds orders and revenue per source in Results, never mixing currencies", () => {
    const order = (
      aiEngine: string | null,
      channel: string,
      totalMicros: bigint,
      currency = "INR",
      cancelled = false,
    ) => ({
      channel,
      aiEngine,
      utmSource: null,
      referrerHost: null,
      currency,
      totalMicros,
      cancelled,
    });
    const { rows, totals } = buildResults({
      visits: [],
      leads: [],
      spend: [],
      orders: [
        order("ChatGPT", "ai", 1_499_000_000n),
        order("ChatGPT", "ai", 999_000_000n),
        order("ChatGPT Ads", "ai", 2_000_000_000n),
        order(null, "search", 500_000_000n),
        order(null, "search", 10_000_000n, "USD"),
        order("ChatGPT", "ai", 9_000_000_000n, "INR", true),
      ],
    });
    const chatgpt = rows.find((r) => r.key === "ai:ChatGPT")!;
    expect(chatgpt).toMatchObject({ orders: 2, revenue: { INR: 2_498_000_000n } });
    expect(rows.find((r) => r.key === "ai:ChatGPT Ads")).toMatchObject({ orders: 1 });
    expect(rows.find((r) => r.key === "search")?.revenue).toEqual({ INR: 500_000_000n, USD: 10_000_000n });
    expect(totals).toMatchObject({
      orders: 5,
      aiOrders: 3,
      aiRevenue: { INR: 4_498_000_000n },
      revenue: { INR: 4_998_000_000n, USD: 10_000_000n },
    });
  });
});

describe("ChatGPT Ads spend (report import)", () => {
  it("joins the ChatGPT Ads row and gives cost per order", () => {
    const { rows } = buildResults({
      visits: [{ channel: "ai", aiEngine: "ChatGPT Ads", utmSource: "chatgpt", referrerHost: null }],
      leads: [],
      spend: [{ platform: "chatgpt_ads", currency: "INR", costMicros: 3_000_000_000n }],
      orders: [
        {
          channel: "ai",
          aiEngine: "ChatGPT Ads",
          utmSource: "chatgpt",
          referrerHost: null,
          currency: "INR",
          totalMicros: 4_000_000_000n,
          cancelled: false,
        },
        {
          channel: "ai",
          aiEngine: "ChatGPT Ads",
          utmSource: "chatgpt",
          referrerHost: null,
          currency: "INR",
          totalMicros: 2_000_000_000n,
          cancelled: false,
        },
      ],
    });
    const ads = rows.find((r) => r.key === "ai:ChatGPT Ads")!;
    expect(ads).toMatchObject({ group: "ai", visits: 1, orders: 2, spend: { INR: 3_000_000_000n }, currency: "INR" });
    expect(ads.costPerOrderMicros).toBe(1_500_000_000n);
    // Organic ChatGPT never receives the ad spend.
    expect(rows.find((r) => r.key === "ai:ChatGPT")).toBeUndefined();
  });
});
