import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AnswerEngineError } from "../errors";
import { GeminiPricingExtractor } from "../gemini/gemini-pricing";
import { buildPricingInstruction, MAX_PRICING_LINES, parsePricingPlans } from "./instruction";

describe("pricing instruction", () => {
  it("numbers the page lines, caps their count and forbids outside knowledge", () => {
    const lines = Array.from({ length: MAX_PRICING_LINES + 5 }, (_, i) => `line ${i + 1}`);
    const text = buildPricingInstruction({ competitorName: "Rival", lines });
    expect(text).toContain("[1] line 1\n[2] line 2");
    expect(text).toContain(`[${MAX_PRICING_LINES}] line ${MAX_PRICING_LINES}`);
    expect(text).not.toContain(`[${MAX_PRICING_LINES + 1}]`);
    expect(text).toContain("Do not use your own knowledge");
  });
});

describe("parsePricingPlans", () => {
  it("accepts line citations and rejects malformed output", () => {
    expect(parsePricingPlans('{"plans":[{"name":"Pro","nameLine":4,"priceLines":[6]}]}')).toEqual([
      { name: "Pro", nameLine: 4, priceLines: [6] },
    ]);
    expect(() => parsePricingPlans('{"plans":[{"name":"Pro","price":"$49"}]}')).toThrow(AnswerEngineError);
    // One over-long name must not invalidate the whole response; verification drops it.
    const long = JSON.stringify({ plans: [{ name: "x".repeat(200), nameLine: 1, priceLines: [] }] });
    expect(parsePricingPlans(long)).toHaveLength(1);
  });

  it("parses a real Gemini response (amplitude.com/pricing)", () => {
    const extractor = new GeminiPricingExtractor({ apiKey: "unused", model: "gemini-2.5-flash" });
    const payload = readFileSync(new URL("../gemini/__fixtures__/real-pricing-response.json", import.meta.url), "utf8");
    const parsed = extractor.parse({
      engine: "gemini",
      model: "gemini-2.5-flash",
      collectionMethod: "api_model",
      providerResponseId: null,
      collectedAt: new Date(),
      payload,
    });
    expect(parsed.plans.map((p) => p.name)).toEqual(["Free", "Plus", "Growth", "Enterprise"]);
    expect(parsed.usage.inputTokens).toBeGreaterThan(0);
  });
});
