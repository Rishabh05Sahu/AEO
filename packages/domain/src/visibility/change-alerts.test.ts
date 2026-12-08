import { describe, expect, it } from "vitest";
import { alertMessage, isAlertWorthy } from "./change-alerts";
import type { AnswerDiff } from "./change-detection";

const diff = (overrides: Partial<AnswerDiff>): AnswerDiff => ({
  kind: "position_changed",
  brandPositionBefore: 1,
  brandPositionAfter: 2,
  competitorsAdded: [],
  competitorsRemoved: [],
  domainsAdded: [],
  domainsRemoved: [],
  ...overrides,
});

describe("isAlertWorthy", () => {
  it.each([
    [diff({ kind: "brand_lost", brandPositionAfter: null }), true],
    [diff({ kind: "brand_gained", brandPositionBefore: null }), true],
    [diff({ brandPositionBefore: 1, brandPositionAfter: 3 }), true],
    [diff({ brandPositionBefore: 3, brandPositionAfter: 1 }), false],
    [diff({ kind: "competitors_changed", brandPositionAfter: 1 }), false],
    [diff({ kind: "sources_changed", brandPositionAfter: 1 }), false],
  ])("case %#", (change, expected) => {
    expect(isAlertWorthy(change)).toBe(expected);
  });
});

describe("alertMessage", () => {
  it("names the brand, engine and prompt, with details", () => {
    const message = alertMessage(diff({ kind: "brand_lost", brandPositionAfter: null, competitorsAdded: ["Rival"] }), {
      brandName: "Acme",
      promptText: "best analytics tools",
      engine: "gemini",
    });
    expect(message).toEqual({
      title: "Acme dropped out of the answer (was #1)",
      body: 'gemini · "best analytics tools". Competitors now mentioned: Rival.',
    });
  });
});
