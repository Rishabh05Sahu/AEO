import { describe, expect, it } from "vitest";
import { brandConcerns, summarizeByEntity, topDescriptors, type SentimentRow } from "./summarize-sentiment";
import { verifySentiment, type SentimentTarget } from "./verify-sentiment";

// Segments: [1] Acme is easy… [2] Rival is powerful…
const answer = `Acme is easy to set up and   great for small teams.
Rival is powerful but expensive at scale.`;
const targets = new Map<string, SentimentTarget>([
  ["E1", { competitorId: null, name: "Acme", aliases: [] }],
  ["E2", { competitorId: "c-rival", name: "Rival", aliases: ["Rival Insights"] }],
]);

describe("verifySentiment", () => {
  it("builds the excerpt from cited segments and keeps descriptors found in the answer", () => {
    const result = verifySentiment(answer, targets, [
      {
        ref: "E1",
        label: "positive",
        evidence: [1],
        descriptors: ["Easy to set up", "great for small teams", "easy to set up", "industry leader", "teams"],
      },
      { ref: "E2", label: "mixed", evidence: [2], descriptors: [] },
    ]);
    expect(result).toMatchObject({ dropped: 0, droppedDescriptors: 2 });
    expect(result.kept).toEqual([
      {
        competitorId: null,
        entityKey: "brand",
        entityName: "Acme",
        label: "positive",
        descriptors: ["Easy to set up", "great for small teams"],
        excerpt: "Acme is easy to set up and great for small teams.",
      },
      expect.objectContaining({ entityKey: "c-rival", label: "mixed" }),
    ]);
  });

  it("attributes bullets in a list-style answer to their section's company", () => {
    const list = [
      "Here are the top tools, considering ease of use and cost.",
      "### 1. Acme",
      "* **Easy setup:** You can be live in a day, which teams love.",
      "### 2. Rival Insights",
      "* **Pricing:** It gets expensive quickly as event volume grows.",
    ].join("\n");
    const result = verifySentiment(list, targets, [
      { ref: "E1", label: "positive", evidence: [3], descriptors: [] },
      { ref: "E2", label: "negative", evidence: [4, 5], descriptors: [] },
    ]);
    expect(result.kept.map((k) => [k.entityName, k.label, k.excerpt])).toEqual([
      ["Acme", "positive", "Easy setup: You can be live in a day, which teams love."],
      ["Rival", "negative", "### 2. Rival Insights Pricing: It gets expensive quickly as event volume grows."],
    ]);
  });

  it("rejects headings alone, introductions, other companies' sections and invalid citations", () => {
    const list = "Here are the top tools, considering ease of use and cost.\n### 1. Acme\n* Fast and simple to use.";
    const result = verifySentiment(list, targets, [
      { ref: "E1", label: "positive", evidence: [2], descriptors: [] },
      { ref: "E1", label: "positive", evidence: [1], descriptors: [] },
      { ref: "E2", label: "positive", evidence: [3], descriptors: [] },
      { ref: "E1", label: "positive", evidence: [3, 9], descriptors: [] },
      { ref: "E1", label: "positive", evidence: [], descriptors: [] },
      { ref: "E9", label: "positive", evidence: [3], descriptors: [] },
    ]);
    expect(result.kept).toEqual([]);
    expect(result.dropped).toBe(6);
  });

  it("keeps only the first result per company", () => {
    const result = verifySentiment(answer, targets, [
      { ref: "E2", label: "mixed", evidence: [2], descriptors: [] },
      { ref: "E2", label: "positive", evidence: [2], descriptors: [] },
    ]);
    expect(result.kept.map((k) => k.label)).toEqual(["mixed"]);
    expect(result.dropped).toBe(1);
  });
});

const row = (overrides: Partial<SentimentRow>): SentimentRow => ({
  snapshotId: "s1",
  entityKey: "brand",
  entityName: "Acme",
  label: "neutral",
  descriptors: [],
  excerpt: "Acme exists.",
  engine: "gemini",
  model: "gemini-2.5-flash",
  collectedAt: new Date("2026-11-01T00:00:00Z"),
  ...overrides,
});

describe("sentiment summaries", () => {
  const rows = [
    row({ snapshotId: "s1", label: "positive", descriptors: ["Easy to set up", "easy to set up"] }),
    row({ snapshotId: "s2", label: "negative", descriptors: ["easy to set up", "pricey"] }),
    row({ snapshotId: "s3", label: "mixed", collectedAt: new Date("2026-11-03T00:00:00Z") }),
    row({ snapshotId: "s1", entityKey: "c1", entityName: "Rival", label: "positive" }),
    row({ snapshotId: "s2", entityKey: "c1", entityName: "Rival", label: "positive" }),
    row({ snapshotId: "s3", entityKey: "c1", entityName: "Rival", label: "neutral" }),
    row({ snapshotId: "s4", entityKey: "c1", entityName: "Rival", label: "neutral" }),
  ];

  it("counts labels per company with the brand first", () => {
    const summary = summarizeByEntity(rows);
    expect(summary.map((s) => [s.entityName, s.analyzed, s.positiveRate])).toEqual([
      ["Acme", 3, 1 / 3],
      ["Rival", 4, 0.5],
    ]);
    expect(summary[0]?.counts).toEqual({ positive: 1, neutral: 0, negative: 1, mixed: 1 });
  });

  it("counts brand descriptors once per answer, case-insensitively", () => {
    expect(topDescriptors(rows)).toEqual([
      { phrase: "easy to set up", answers: 2 },
      { phrase: "pricey", answers: 1 },
    ]);
  });

  it("lists the newest negative or mixed brand portrayals", () => {
    expect(brandConcerns(rows).map((r) => [r.snapshotId, r.label])).toEqual([
      ["s3", "mixed"],
      ["s2", "negative"],
    ]);
  });
});

describe("attribution", () => {
  const targets = [
    { ref: "mixpanel", names: ["Mixpanel"] },
    { ref: "amplitude", names: ["Amplitude"] },
  ];
  // As segmented from a real list-style answer (2026-12-01).
  const segments = [
    "### 1. Amplitude",
    "Powerful Segmentation: Allows granular segmentation of users and accounts.",
    "### 2. Mixpanel",
    "Event-Based Tracking: Similar to Amplitude, it's strong for tracking specific user actions.",
    "Real-time Analytics: Get immediate insights into how users interact.",
    "Rival tools such as Amplitude are pricier.",
  ];

  it("attributes bullets to their section heading, ignoring passing mentions of other companies", async () => {
    const { isAttributedSegment } = await import("./evidence-text");
    expect(isAttributedSegment(segments, 4, segments[4]!, "mixpanel", targets)).toBe(true);
    expect(isAttributedSegment(segments, 4, segments[4]!, "amplitude", targets)).toBe(false);
    expect(isAttributedSegment(segments, 1, segments[1]!, "amplitude", targets)).toBe(true);
  });

  it("never credits a passage naming another company (and not this one) to this one", async () => {
    const { isAttributedSegment } = await import("./evidence-text");
    expect(isAttributedSegment(segments, 5, segments[5]!, "mixpanel", targets)).toBe(false);
    expect(isAttributedSegment(segments, 3, segments[3]!, "mixpanel", targets)).toBe(false);
  });

  it("falls back to the last company named in prose without headings", async () => {
    const { isAttributedSegment } = await import("./evidence-text");
    const prose = ["Many teams compare Amplitude and Mixpanel for this.", "It is easy to set up for small teams."];
    expect(isAttributedSegment(prose, 1, prose[1]!, "mixpanel", targets)).toBe(true);
  });
});
