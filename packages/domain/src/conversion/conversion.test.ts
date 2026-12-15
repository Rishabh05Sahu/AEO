import { describe, expect, it } from "vitest";
import type { ResultRow } from "../results/results";
import { buildConversion } from "./conversion";

const row = (label: string, over: Partial<ResultRow> = {}): ResultRow => ({
  key: `ai:${label}`,
  group: "ai",
  label,
  visits: 0,
  cartVisits: 0,
  checkoutVisits: 0,
  leads: 0,
  qualified: 0,
  won: 0,
  orders: 0,
  revenue: {},
  spend: {},
  costPerLeadMicros: null,
  costPerWonMicros: null,
  costPerOrderMicros: null,
  currency: null,
  ...over,
});
const engine = (engine: string, answers: number, brandMentionRate: number, collectionMethod = "api") => ({
  engine,
  collectionMethod,
  answers,
  brandMentionRate,
  brandShareOfVoice: 0,
  brandAveragePosition: brandMentionRate > 0 ? 2 : null,
});

describe("conversion funnel per assistant (CNV-01)", () => {
  it("joins visibility and outcomes per assistant, keeping assistant ads apart", () => {
    const { assistants, totals } = buildConversion({
      engines: [engine("openai", 10, 0.3), engine("gemini", 10, 0)],
      results: [
        row("ChatGPT", { visits: 40, leads: 2, qualified: 1, orders: 3, revenue: { INR: 4_500_000_000n } }),
        row("ChatGPT Ads", { visits: 10, orders: 1, revenue: { INR: 2_000_000_000n } }),
        row("Perplexity", { visits: 5 }),
        { ...row("Search (organic)", { visits: 999, orders: 50 }), group: "organic", key: "search" },
      ],
    });
    const chatgpt = assistants.find((a) => a.assistant === "ChatGPT")!;
    expect(chatgpt).toMatchObject({
      answers: 10,
      mentionRate: 0.3,
      visits: 40,
      adVisits: 10,
      orders: 3,
      adOrders: 1,
      revenue: { INR: 4_500_000_000n },
      adRevenue: { INR: 2_000_000_000n },
      conversionRate: 6 / 50,
    });
    expect(assistants[0]?.assistant).toBe("ChatGPT");
    expect(assistants.find((a) => a.assistant === "Gemini")).toMatchObject({ answers: 10, mentionRate: 0, visits: 0 });
    // Traffic from an assistant we do not monitor still appears, with no visibility numbers.
    expect(assistants.find((a) => a.assistant === "Perplexity")).toMatchObject({ answers: 0, mentionRate: null });
    expect(totals).toMatchObject({
      answers: 20,
      mentionRate: 0.15,
      visits: 55,
      leads: 2,
      orders: 4,
      revenue: { INR: 6_500_000_000n },
    });
  });

  it("weights mention rate by answers across collection methods, and handles no data", () => {
    const { assistants } = buildConversion({
      engines: [engine("openai", 30, 0.5, "web"), engine("openai", 10, 0.1, "api")],
      results: [],
    });
    expect(assistants[0]?.mentionRate).toBeCloseTo(0.4);
    expect(buildConversion({ engines: [], results: [] }).totals).toMatchObject({
      answers: 0,
      mentionRate: null,
      conversionRate: null,
    });
  });
});
