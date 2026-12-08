import { describe, expect, it } from "vitest";
import { numbersIn, verifyBattlecard } from "./verify-battlecard";

const evidence = [
  { id: "E1", text: "Rival was mentioned in 62% of 40 AI answers in the last 30 days; Acme in 35%." },
  { id: "E2", text: 'Rival plan "Pro": $1,200 per year (rival.io/pricing, line 14).' },
  { id: "E3", text: 'AI answers describe Rival as "easy to set up" (3 answers).' },
];

describe("verifyBattlecard", () => {
  it("keeps cited bullets whose numbers are in the cited evidence", () => {
    const { bullets, dropped } = verifyBattlecard(evidence, [
      { section: "summary", text: "Rival appears in 62% of answers versus 35% for Acme.", cites: ["E1"] },
      { section: "pricing", text: "Pro costs $1200 a year.", cites: ["E2", "E9"] },
      { section: "strengths", text: "Buyers hear that Rival is easy to set up.", cites: ["E3"] },
    ]);
    expect(bullets.map((b) => [b.section, b.cites])).toEqual([
      ["summary", ["E1"]],
      ["pricing", ["E2"]],
      ["strengths", ["E3"]],
    ]);
    expect(Object.values(dropped).every((n) => n === 0)).toBe(true);
  });

  it("drops uncited bullets and bullets with numbers the cited evidence does not contain", () => {
    const { bullets, dropped } = verifyBattlecard(evidence, [
      { section: "summary", text: "Rival is the market leader.", cites: [] },
      { section: "summary", text: "Rival is popular.", cites: ["E7"] },
      { section: "pricing", text: "Pro costs $99 per month.", cites: ["E2"] },
      { section: "summary", text: "Rival appears in 62% of answers.", cites: ["E3"] },
      { section: "weaknesses", text: "x".repeat(400), cites: ["E1"] },
    ]);
    expect(bullets).toEqual([]);
    expect(dropped).toEqual({ no_valid_citation: 2, unsupported_number: 2, too_long: 1, section_full: 0 });
  });

  it("caps bullets per section", () => {
    const many = Array.from({ length: 7 }, () => ({
      section: "summary" as const,
      text: "Rival is visible.",
      cites: ["E1"],
    }));
    const { bullets, dropped } = verifyBattlecard(evidence, many);
    expect(bullets).toHaveLength(5);
    expect(dropped.section_full).toBe(2);
  });
});

describe("numbersIn", () => {
  it("normalizes thousands separators and trailing decimals", () => {
    expect(numbersIn("$1,200 and 49.00 or 9.99 in 2026")).toEqual(["1200", "49", "9.99", "2026"]);
  });
});
