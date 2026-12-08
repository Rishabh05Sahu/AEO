import { describe, expect, it } from "vitest";
import { AnswerEngineError } from "../errors";
import { FixtureAdCreativeWriter } from "../fixture/fixture-ad-creative";
import { buildAdCreativeInstruction, parseAdCreative } from "./instruction";
import type { AdCreativeRequest } from "./types";

const request: AdCreativeRequest = {
  brandName: "Acme",
  platform: "google_rsa",
  objective: "Book demos",
  audience: "Marketing leads",
  offer: null,
  tone: null,
  landingUrl: "https://acme.com/demo",
  evidence: [{ id: "C1", text: "Acme states: plans start at $49 per month" }],
  competitorAds: [{ id: "X1", text: "Rival: the fastest analytics" }],
  variants: 2,
};

describe("ad creative instruction", () => {
  it("grounds copy in numbered evidence, gives platform limits and forbids copying", () => {
    const text = buildAdCreativeInstruction(request);
    expect(text).toContain("[C1] Acme states: plans start at $49 per month");
    expect(text).toContain("headlines: 10 to 15 headlines, each at most 30 characters");
    expect(text).toContain("Do not state any number, price, percentage");
    expect(text).toContain("Offer: none stated; do not invent one");
    expect(text).toContain("Competitor ads (do not copy):\n[X1] Rival: the fastest analytics");
    expect(text).not.toMatch(/\n\n\n/);
  });

  it("leaves out the competitor section when there are none", () => {
    const text = buildAdCreativeInstruction({ ...request, platform: "meta", competitorAds: [] });
    expect(text).toContain("Platform: Meta");
    expect(text).not.toContain("Competitor ads");
  });
});

describe("parseAdCreative", () => {
  it("fills missing optional fields and rejects malformed output", () => {
    expect(parseAdCreative('{"variants":[{"angle":"A","headlines":["H"]}]}')).toEqual([
      { angle: "A", primaryText: "", headlines: ["H"], descriptions: [], cta: "", cites: [] },
    ]);
    expect(() => parseAdCreative("not json")).toThrow(AnswerEngineError);
    expect(() => parseAdCreative('{"variants":"x"}')).toThrow(AnswerEngineError);
  });

  it("round-trips the fixture writer's synthetic output", async () => {
    const writer = new FixtureAdCreativeWriter();
    const parsed = writer.parse(await writer.write(request));
    expect(parsed.variants).toHaveLength(2);
    expect(parsed.variants[0]!.headlines.length).toBeGreaterThanOrEqual(3);
    expect(parsed.variants[0]!.cites).toEqual(["C1"]);
  });
});
