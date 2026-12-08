import { describe, expect, it } from "vitest";
import { computeVisibility, type SnapshotEvidence } from "./metrics";

const day1 = new Date("2026-11-28T10:00:00Z");
const day2 = new Date("2026-11-29T10:00:00Z");

const snapshots: SnapshotEvidence[] = [
  {
    collectedAt: day1,
    mentions: [
      { competitorId: "rival", position: 1 },
      { competitorId: null, position: 2 },
    ],
    citations: [
      { domain: "g2.com", owner: "other" },
      { domain: "acme.com", owner: "brand" },
    ],
  },
  {
    collectedAt: day1,
    mentions: [{ competitorId: "rival", position: 1 }],
    citations: [{ domain: "g2.com", owner: "other" }],
  },
  { collectedAt: day2, mentions: [{ competitorId: null, position: 1 }], citations: [] },
  { collectedAt: day2, mentions: [], citations: [] },
];

const entities = [
  { competitorId: null, name: "Acme" },
  { competitorId: "rival", name: "Rival" },
];

describe("computeVisibility", () => {
  const metrics = computeVisibility(snapshots, entities);

  it("computes mention rate, share of voice and average position per entity", () => {
    expect(metrics.totalAnswers).toBe(4);
    expect(metrics.entities).toEqual([
      {
        competitorId: null,
        name: "Acme",
        answersMentioned: 2,
        mentionRate: 0.5,
        shareOfVoice: 0.5,
        averagePosition: 1.5,
      },
      {
        competitorId: "rival",
        name: "Rival",
        answersMentioned: 2,
        mentionRate: 0.5,
        shareOfVoice: 0.5,
        averagePosition: 1,
      },
    ]);
  });

  it("ranks cited domains", () => {
    expect(metrics.topDomains).toEqual([
      { domain: "g2.com", owner: "other", citations: 2 },
      { domain: "acme.com", owner: "brand", citations: 1 },
    ]);
  });

  it("builds a daily brand mention trend", () => {
    expect(metrics.daily).toEqual([
      { date: "2026-11-28", answers: 2, brandMentionRate: 0.5 },
      { date: "2026-11-29", answers: 2, brandMentionRate: 0.5 },
    ]);
  });

  it("returns zeros, not NaN, without data", () => {
    const empty = computeVisibility([], entities);
    expect(empty.entities[0]).toMatchObject({ mentionRate: 0, shareOfVoice: 0, averagePosition: null });
  });
});
