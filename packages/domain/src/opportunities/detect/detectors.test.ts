import { describe, expect, it } from "vitest";
import { metricValue } from "../measure";
import { fromCrawlerAccess, fromStaleClaims } from "./other-detectors";
import type { AnswerFacts } from "./types";
import { detectGaps, detectTrends } from "./visibility-detectors";

const NOW = new Date("2026-12-01T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const ctx = {
  brandId: "b1",
  brandDomain: "acme.com",
  competitors: [{ id: "c1", name: "Rival" }],
  prompts: [
    { id: "p1", text: "best analytics tool for startups" },
    { id: "p2", text: "how do funnels work" },
  ],
  now: NOW,
};

/** n answers `daysAgo` days old; `brand`/`rival`/`cite` say how many of them mention or cite. */
function answers(
  n: number,
  age: number,
  opts: { brand?: number; rival?: number; cite?: string[]; promptId?: string; citeCount?: number },
) {
  return Array.from({ length: n }, (_, i): AnswerFacts => ({
    id: `${age}-${i}`,
    promptId: opts.promptId ?? (i % 2 ? "p2" : "p1"),
    collectedAt: daysAgo(age),
    mentions: [
      ...(i < (opts.brand ?? 0) ? [{ competitorId: null, position: 1 }] : []),
      ...(i < (opts.rival ?? 0) ? [{ competitorId: "c1", position: 2 }] : []),
    ],
    citations:
      i < (opts.citeCount ?? n)
        ? (opts.cite ?? []).map((domain) => ({
            domain,
            owner: domain === "acme.com" ? ("brand" as const) : ("other" as const),
          }))
        : [],
  }));
}

describe("detectTrends", () => {
  it("needs 10 answers in each week", () => {
    expect(detectTrends([...answers(9, 10, { brand: 9 }), ...answers(10, 2, {})], ctx)).toEqual({
      ran: false,
      candidates: [],
    });
  });

  it("reports a brand decline, a competitor gain and a citation loss with their numbers and score formula", () => {
    const previous = answers(10, 10, { brand: 8, rival: 2, cite: ["acme.com"], citeCount: 5 });
    const current = answers(10, 2, { brand: 3, rival: 6, cite: ["acme.com"], citeCount: 1 });
    const { ran, candidates } = detectTrends([...previous, ...current], ctx);
    expect(ran).toBe(true);
    expect(candidates.map((c) => [c.type, c.score])).toEqual([
      ["visibility_decline", 100],
      ["competitor_gain", 100],
      ["citation_loss", 100],
    ]);
    expect(candidates[0]).toMatchObject({
      title: "AI mentions of your brand fell from 80% to 30%",
      metric: { kind: "brand_mention_rate" },
    });
    expect(candidates[0]!.reason).toContain(
      "dropped 50 points week over week (10 answers the week before, 10 this week)",
    );
    expect(candidates[1]).toMatchObject({
      key: "competitor:c1",
      metric: { kind: "competitor_mention_rate", competitorId: "c1" },
    });
  });

  it("ignores changes under 10 points", () => {
    const { candidates } = detectTrends([...answers(10, 10, { brand: 5 }), ...answers(10, 2, { brand: 5 })], ctx);
    expect(candidates).toEqual([]);
  });
});

describe("detectGaps", () => {
  it("finds publishers that cite competitors but not you, and high-intent prompts you lose", () => {
    const losing = answers(4, 3, { rival: 4, cite: ["g2.com"], promptId: "p1" });
    const other = answers(4, 3, { rival: 4, cite: ["blog.example"], promptId: "p2", citeCount: 2 });
    const candidates = detectGaps([...losing, ...other], ctx);
    expect(candidates.map((c) => [c.type, c.key, c.score])).toEqual([
      ["publisher", "domain:g2.com", 70],
      ["high_intent_prompt", "prompt:p1", 90],
    ]);
    expect(candidates[1]!.reason).toBe(
      "You appear in 0% of 4 answers from the last 30 days; Rival appears in 4. Buying intent is detected by keywords in the question.",
    );
  });
});

describe("other detectors", () => {
  it("flags blocked answer and search crawlers but not training crawlers", () => {
    const found = fromCrawlerAccess("b1", [
      { token: "GPTBot", operator: "OpenAI", purpose: "training", allowed: false, rule: "Disallow: /" },
      { token: "OAI-SearchBot", operator: "OpenAI", purpose: "search", allowed: false, rule: "Disallow: /" },
      { token: "Googlebot", operator: "Google", purpose: "search_engine", allowed: true, rule: null },
    ]);
    expect(found.map((c) => [c.key, c.score])).toEqual([["crawler:OAI-SearchBot", 75]]);
  });

  it("flags claims verified more than 180 days ago", () => {
    const found = fromStaleClaims(
      "b1",
      [
        { id: "a", text: "Old", verifiedAt: daysAgo(200) },
        { id: "b", text: "Fresh", verifiedAt: daysAgo(10) },
        { id: "c", text: "Never", verifiedAt: null },
      ],
      NOW,
    );
    expect(found.map((c) => c.key)).toEqual(["claim:a"]);
  });
});

describe("metricValue", () => {
  it("measures each metric kind and scopes prompt metrics to the prompt", () => {
    const set = answers(4, 1, { brand: 1, rival: 2, cite: ["acme.com"], citeCount: 3 });
    expect(metricValue(set, { kind: "brand_mention_rate" })).toEqual({ value: 0.25, answers: 4 });
    expect(metricValue(set, { kind: "competitor_mention_rate", competitorId: "c1" })).toEqual({
      value: 0.5,
      answers: 4,
    });
    expect(metricValue(set, { kind: "domain_citation_rate", domain: "acme.com" })).toEqual({ value: 0.75, answers: 4 });
    expect(metricValue(set, { kind: "prompt_mention_rate", promptId: "p1" })).toEqual({ value: 0.5, answers: 2 });
    expect(metricValue([], { kind: "brand_mention_rate" })).toEqual({ value: null, answers: 0 });
  });
});
