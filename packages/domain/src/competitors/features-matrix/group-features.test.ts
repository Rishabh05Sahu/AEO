import { describe, expect, it } from "vitest";
import { groupFeatures, type FeatureItem } from "./group-features";

const unit = (v: number[]) => {
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
};
const item = (competitorId: string, name: string): FeatureItem => ({
  competitorId,
  pageId: `page-${competitorId}`,
  name,
  key: name.toLowerCase(),
  line: 1,
});

describe("groupFeatures", () => {
  it("groups features by meaning across competitors, shared capabilities first, names from the shortest member", () => {
    const items = [
      item("rival", "Funnel analysis"),
      item("stellar", "Funnels"),
      item("rival", "Session replay"),
      item("stellar", "Heatmaps"),
      item("nimbus", "funnels"),
    ];
    const vectors = new Map([
      ["funnel analysis", unit([1, 0.05, 0])],
      ["funnels", unit([1, 0, 0])],
      ["session replay", unit([0, 1, 0])],
      ["heatmaps", unit([0, 0, 1])],
    ]);
    const groups = groupFeatures(items, vectors, 0.9);
    expect(groups.map((g) => [g.name, g.competitors, g.members.map((m) => m.name)])).toEqual([
      ["Funnels", 3, ["Funnel analysis", "Funnels", "funnels"]],
      ["Heatmaps", 1, ["Heatmaps"]],
      ["Session replay", 1, ["Session replay"]],
    ]);
  });

  it("leaves out features without a vector", () => {
    expect(groupFeatures([item("rival", "Unknown")], new Map())).toEqual([]);
  });
});
