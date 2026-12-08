import { describe, expect, it } from "vitest";
import { rankSuggestions } from "./rank-suggestions";
import { entityKey, verifyEntities } from "./verify-entities";

// Segments: [1] For analytics, try Heap or PostHog. [2] Amplitude Analytics is popular. [3] Pendo, Inc. adds guides.
const answer = "For analytics, try Heap or PostHog.\nAmplitude Analytics is popular.\nPendo, Inc. adds guides.";

describe("verifyEntities", () => {
  it("keeps names found in cited segments and skips tracked companies, also inside longer names", () => {
    const result = verifyEntities(
      answer,
      [
        { name: "Heap", evidence: [1], competes: true },
        { name: "PostHog", evidence: [2, 1], competes: true },
        { name: "Amplitude Analytics", evidence: [2], competes: true },
        { name: "Pendo, Inc.", evidence: [3], competes: false },
        { name: "posthog", evidence: [1], competes: true },
        { name: "Mixpanel", evidence: [1], competes: true },
        { name: "Heap", evidence: [9], competes: true },
      ],
      ["Acme", "Amplitude"],
    );
    expect(result.entities).toEqual([
      { key: "heap", name: "Heap", excerpt: "For analytics, try Heap or PostHog.", competes: true },
      { key: "posthog", name: "PostHog", excerpt: "For analytics, try Heap or PostHog.", competes: true },
      { key: "pendo", name: "Pendo, Inc.", excerpt: "Pendo, Inc. adds guides.", competes: false },
    ]);
    expect(result.dropped).toBe(4);
  });

  it("matches whole words only", () => {
    expect(verifyEntities("Heapster is new.", [{ name: "Heap", evidence: [1], competes: true }], []).entities).toEqual(
      [],
    );
  });
});

describe("entityKey", () => {
  it("normalizes case, punctuation and legal suffixes", () => {
    expect(entityKey("PostHog, Inc.")).toBe("posthog");
    expect(entityKey("Google  Analytics 4")).toBe("google analytics 4");
    expect(entityKey("Google Analytics (GA4)")).toBe("google analytics");
  });
});

describe("rankSuggestions", () => {
  const row = (key: string, snapshotId: string, competes: boolean) => ({
    key,
    name: key,
    excerpt: `${key} is named.`,
    competes,
    snapshotId,
    engine: "gemini",
  });

  it("puts likely competitors first, counts distinct answers and skips excluded keys", () => {
    const ranked = rankSuggestions(
      [
        row("excel", "s1", false),
        row("excel", "s2", false),
        row("excel", "s3", false),
        row("heap", "s1", true),
        row("heap", "s1", true),
        row("pendo", "s2", true),
        row("pendo", "s3", false),
        row("rival", "s1", true),
      ],
      new Set(["rival"]),
      10,
    );
    expect(ranked.map((r) => [r.key, r.answers, r.likelyCompetitor])).toEqual([
      ["pendo", 2, true],
      ["heap", 1, true],
      ["excel", 3, false],
    ]);
  });
});
