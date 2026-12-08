import { describe, expect, it } from "vitest";
import { computeEngineVisibility, type EngineSnapshotEvidence } from "./engine-metrics";

const at = new Date("2026-11-30T00:00:00Z");
const snapshot = (
  engine: string,
  collectionMethod: string,
  mentions: EngineSnapshotEvidence["mentions"],
): EngineSnapshotEvidence => ({ engine, collectionMethod, collectedAt: at, mentions, citations: [] });

describe("computeEngineVisibility", () => {
  it("computes brand visibility per engine and keeps the collection method", () => {
    const rows = computeEngineVisibility(
      [
        snapshot("gemini", "api_model", [
          { competitorId: null, position: 2 },
          { competitorId: "rival", position: 1 },
        ]),
        snapshot("gemini", "api_model", []),
        snapshot("openai", "api_search_grounded", [{ competitorId: null, position: 1 }]),
      ],
      "Acme",
    );
    expect(rows).toEqual([
      {
        engine: "gemini",
        collectionMethod: "api_model",
        answers: 2,
        brandMentionRate: 0.5,
        brandShareOfVoice: 0.5,
        brandAveragePosition: 2,
      },
      {
        engine: "openai",
        collectionMethod: "api_search_grounded",
        answers: 1,
        brandMentionRate: 1,
        brandShareOfVoice: 1,
        brandAveragePosition: 1,
      },
    ]);
  });
});
