import { describe, expect, it } from "vitest";
import { diffAnswers, type AnswerEvidence } from "./change-detection";

const names = new Map([
  ["c-rival", "Rival"],
  ["c-other", "Other"],
]);
const evidence = (
  brandPosition: number | null,
  competitorIds: string[] = [],
  domains: string[] = [],
): AnswerEvidence => ({
  brandPosition,
  competitorIds,
  domains,
});

describe("diffAnswers", () => {
  it("reports nothing when only wording could have changed", () => {
    expect(diffAnswers(evidence(1, ["c-rival"], ["g2.com"]), evidence(1, ["c-rival"], ["g2.com"]), names)).toBeNull();
  });

  it("prioritises the brand dropping out of the answer", () => {
    expect(diffAnswers(evidence(2, ["c-rival"]), evidence(null, ["c-rival", "c-other"]), names)).toEqual({
      kind: "brand_lost",
      brandPositionBefore: 2,
      brandPositionAfter: null,
      competitorsAdded: ["Other"],
      competitorsRemoved: [],
      domainsAdded: [],
      domainsRemoved: [],
    });
  });

  it.each([
    [evidence(null), evidence(3), "brand_gained"],
    [evidence(1), evidence(2), "position_changed"],
    [evidence(1, ["c-rival"]), evidence(1), "competitors_changed"],
    [evidence(1, [], ["a.com"]), evidence(1, [], ["b.com"]), "sources_changed"],
  ])("classifies %#", (previous, current, kind) => {
    expect(diffAnswers(previous, current, names)?.kind).toBe(kind);
  });

  it("lists domain changes sorted and de-duplicated", () => {
    const diff = diffAnswers(evidence(1, [], ["b.com", "a.com"]), evidence(1, [], ["c.com", "c.com", "a.com"]), names);
    expect(diff).toMatchObject({ domainsAdded: ["c.com"], domainsRemoved: ["b.com"] });
  });
});
