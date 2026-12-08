import type { AnswerDiff } from "./change-detection";
import { describe, expect, it } from "vitest";
import { describeChange } from "./describe-change";

const base: AnswerDiff = {
  kind: "position_changed",
  brandPositionBefore: 3,
  brandPositionAfter: 1,
  competitorsAdded: [],
  competitorsRemoved: [],
  domainsAdded: [],
  domainsRemoved: [],
};

describe("describeChange", () => {
  it("describes improvements and declines in position", () => {
    expect(describeChange(base, "Acme")).toMatchObject({ headline: "Acme moved from #3 to #1", tone: "positive" });
    expect(describeChange({ ...base, brandPositionBefore: 1, brandPositionAfter: 2 }, "Acme").tone).toBe("negative");
  });

  it("describes the brand dropping out with supporting details", () => {
    const result = describeChange(
      { ...base, kind: "brand_lost", brandPositionBefore: 2, brandPositionAfter: null, competitorsAdded: ["Rival"] },
      "Acme",
    );
    expect(result).toEqual({
      headline: "Acme dropped out of the answer (was #2)",
      tone: "negative",
      details: ["Competitors now mentioned: Rival"],
    });
  });

  it("describes source changes neutrally", () => {
    const result = describeChange(
      { ...base, kind: "sources_changed", brandPositionBefore: 1, domainsAdded: ["g2.com"], domainsRemoved: ["x.com"] },
      "Acme",
    );
    expect(result.tone).toBe("neutral");
    expect(result.details).toEqual(["New sources: g2.com", "Sources dropped: x.com"]);
  });
});
