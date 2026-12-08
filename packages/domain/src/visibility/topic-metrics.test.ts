import { describe, expect, it } from "vitest";
import { computeTopicVisibility } from "./topic-metrics";

const retention = { id: "t1", name: "Retention" };
const funnels = { id: "t2", name: "Funnels" };

describe("computeTopicVisibility", () => {
  it("is empty until prompts have topics", () => {
    expect(
      computeTopicVisibility(
        [{ promptId: "p1", brandPosition: 1, leadingCompetitor: null }],
        [{ id: "p1", topic: null }],
      ),
    ).toEqual([]);
  });

  it("rolls answers up per topic, weakest topics first and ungrouped prompts last", () => {
    const rows = computeTopicVisibility(
      [
        { promptId: "p1", brandPosition: 1, leadingCompetitor: null },
        { promptId: "p2", brandPosition: null, leadingCompetitor: "Rival" },
        { promptId: "p3", brandPosition: null, leadingCompetitor: "Rival" },
        { promptId: "p3", brandPosition: 3, leadingCompetitor: "Stellar" },
        { promptId: "p4", brandPosition: 2, leadingCompetitor: null },
      ],
      [
        { id: "p1", topic: retention },
        { id: "p2", topic: retention },
        { id: "p3", topic: funnels },
        { id: "p4", topic: null },
        { id: "p5", topic: funnels },
      ],
    );
    expect(rows).toEqual([
      {
        topicId: "t1",
        name: "Retention",
        prompts: 2,
        answers: 2,
        brandMentionRate: 0.5,
        brandAveragePosition: 1,
        topCompetitor: "Rival",
      },
      {
        topicId: "t2",
        name: "Funnels",
        prompts: 2,
        answers: 2,
        brandMentionRate: 0.5,
        brandAveragePosition: 3,
        topCompetitor: "Rival",
      },
      {
        topicId: null,
        name: "Not in a topic",
        prompts: 1,
        answers: 1,
        brandMentionRate: 1,
        brandAveragePosition: 2,
        topCompetitor: null,
      },
    ]);
  });
});
