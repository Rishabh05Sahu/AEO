import { describe, expect, it } from "vitest";
import { computeMarketVisibility, type MarketSnapshotEvidence } from "./market-metrics";

const at = new Date("2026-12-01T00:00:00Z");
const answer = (promptId: string, mentions: MarketSnapshotEvidence["mentions"]): MarketSnapshotEvidence => ({
  collectedAt: at,
  promptRun: { promptId },
  mentions,
  citations: [],
});
const entities = [
  { competitorId: null, name: "Acme" },
  { competitorId: "r", name: "Rival" },
];

describe("computeMarketVisibility (A7)", () => {
  it("splits visibility by country and language, keeping markets without answers", () => {
    const prompts = [
      { id: "p1", country: "US", language: "en" },
      { id: "p2", country: "US", language: "en" },
      { id: "p3", country: "IN", language: "hi" },
      { id: "p4", country: "JP", language: "ja" },
    ];
    const rows = computeMarketVisibility(
      [
        answer("p1", [{ competitorId: null, position: 1 }]),
        answer("p2", [{ competitorId: "r", position: 1 }]),
        answer("p3", [
          { competitorId: "r", position: 1 },
          { competitorId: null, position: 2 },
        ]),
        answer("gone", [{ competitorId: null, position: 1 }]),
      ],
      prompts,
      entities,
    );
    expect(rows).toEqual([
      expect.objectContaining({ country: "US", language: "en", prompts: 2, answers: 2, brandMentionRate: 0.5 }),
      expect.objectContaining({
        country: "IN",
        language: "hi",
        prompts: 1,
        answers: 1,
        brandMentionRate: 1,
        brandAveragePosition: 2,
        leadingCompetitor: "Rival",
      }),
      expect.objectContaining({ country: "JP", language: "ja", prompts: 1, answers: 0, brandMentionRate: 0 }),
    ]);
  });
});
