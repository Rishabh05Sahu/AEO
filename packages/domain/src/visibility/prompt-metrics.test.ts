import { describe, expect, it } from "vitest";
import { computePromptVisibility } from "./prompt-metrics";

const prompts = [
  { id: "p1", text: "best analytics tools" },
  { id: "p2", text: "cheap analytics tools" },
  { id: "p3", text: "never run" },
];

describe("computePromptVisibility", () => {
  const rows = computePromptVisibility(
    [
      { promptId: "p1", brandPosition: 1, leadingCompetitor: "Rival" },
      { promptId: "p1", brandPosition: 3, leadingCompetitor: "Rival" },
      { promptId: "p2", brandPosition: null, leadingCompetitor: "Rival" },
      { promptId: "p2", brandPosition: null, leadingCompetitor: "Other" },
      { promptId: "p2", brandPosition: 2, leadingCompetitor: "Rival" },
    ],
    prompts,
  );

  it("lists weakest prompts first and omits prompts without answers", () => {
    expect(rows.map((row) => row.promptId)).toEqual(["p2", "p1"]);
  });

  it("computes brand mention rate, average position and the dominant competitor", () => {
    expect(rows[0]).toEqual({
      promptId: "p2",
      text: "cheap analytics tools",
      answers: 3,
      brandMentionRate: 0.333,
      brandAveragePosition: 2,
      topCompetitor: "Rival",
    });
    expect(rows[1]).toMatchObject({ brandMentionRate: 1, brandAveragePosition: 2 });
  });
});
