import { describe, expect, it } from "vitest";
import { clusterPrompts, type EmbeddedPrompt } from "./cluster";
import { matchExistingTopics, nameTopic, overlap } from "./topic-names";

const unit = (values: number[]) => {
  const length = Math.hypot(...values);
  return values.map((v) => v / length);
};
const prompt = (id: string, values: number[]): EmbeddedPrompt => ({ id, vector: unit(values) });

// Two clear directions plus an outlier.
const prompts = [
  prompt("p1", [1, 0.1, 0]),
  prompt("p2", [1, 0.15, 0]),
  prompt("p3", [0.1, 1, 0]),
  prompt("p4", [0.12, 1, 0.05]),
  prompt("p5", [0, 0, 1]),
];

describe("clusterPrompts", () => {
  it("groups similar prompts and leaves outliers ungrouped", () => {
    const result = clusterPrompts(prompts, [], 0.9);
    expect(result.groups).toEqual([
      ["p1", "p2"],
      ["p3", "p4"],
    ]);
    expect(result.ungrouped).toEqual(["p5"]);
    expect(result.anchored.size).toBe(0);
  });

  it("is deterministic regardless of input order", () => {
    const shuffled = [prompts[4]!, prompts[2]!, prompts[0]!, prompts[3]!, prompts[1]!];
    expect(clusterPrompts(shuffled, [], 0.9)).toEqual(clusterPrompts(prompts, [], 0.9));
  });

  it("attaches prompts to curated topics before grouping the rest", () => {
    const anchors = [{ topicId: "t-curated", vectors: [unit([1, 0.12, 0])] }];
    const result = clusterPrompts(prompts, anchors, 0.9);
    expect([...result.anchored]).toEqual([
      ["p1", "t-curated"],
      ["p2", "t-curated"],
    ]);
    expect(result.groups).toEqual([["p3", "p4"]]);
  });

  it("uses average linkage, so a chain of near neighbours does not collapse into one group", () => {
    const chain = [
      prompt("a", [1, 0]),
      prompt("b", [0.92, 0.39]),
      prompt("c", [0.71, 0.71]),
      prompt("d", [0.39, 0.92]),
    ];
    const result = clusterPrompts(chain, [], 0.9);
    expect(result.groups.flat().length + result.ungrouped.length).toBe(4);
    expect(result.groups.every((group) => group.length < 4)).toBe(true);
  });
});

describe("nameTopic", () => {
  it("names a topic after words most prompts share, without company names", () => {
    expect(
      nameTopic(
        [
          "How do I measure retention cohorts?",
          "Retention cohort analysis in Amplitude",
          "Cohort retention benchmarks",
        ],
        ["Amplitude"],
      ),
    ).toBe("Retention, cohorts");
  });

  it("falls back to the alphabetically first prompt when nothing is shared", () => {
    expect(nameTopic(["Zebra tracking", "Alpha metrics"], [])).toBe("Alpha metrics");
  });
});

describe("matchExistingTopics", () => {
  it("keeps topic identity when most members stay together, each topic used once", () => {
    const groups = [
      ["p1", "p2", "p3"],
      ["p4", "p5"],
      ["p6", "p7"],
    ];
    const existing = [
      { id: "t-a", members: ["p1", "p2"] },
      { id: "t-b", members: ["p4", "p5", "p9"] },
      { id: "t-c", members: ["p8", "p6"] },
    ];
    expect([...matchExistingTopics(groups, existing)].sort()).toEqual([
      [0, "t-a"],
      [1, "t-b"],
    ]);
    expect(overlap(new Set(["p6", "p7"]), new Set(["p8", "p6"]))).toBeCloseTo(1 / 3);
  });
});
