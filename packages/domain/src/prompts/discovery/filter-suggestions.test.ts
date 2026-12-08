import type { ProposedPrompt } from "@acknowleg/answer-engines";
import { describe, expect, it } from "vitest";
import { filterSuggestions, promptKey } from "./filter-suggestions";

const brand = { competitorId: null, name: "Acme", aliases: ["Acme Analytics"], domain: "acme.com" };
const p = (text: string): ProposedPrompt => ({ text, intent: "category", rationale: " why " });

describe("promptKey", () => {
  it("ignores case, spacing and trailing punctuation", () => {
    expect(promptKey("Best  Analytics tools?")).toBe(promptKey("best analytics tools"));
  });
});

describe("filterSuggestions", () => {
  it("drops branded, duplicate, invalid and over-limit suggestions", () => {
    const result = filterSuggestions(
      [
        p("Best analytics tools for startups?"),
        p("Is Acme good for funnels?"),
        p("Alternatives to acme.com for SaaS"),
        p("best analytics tools for startups"),
        p("What do PMs use for retention analysis?"),
        p("Hi?"),
        p("Acmesoft vs Rival for product analytics"),
        p("One more valid question about dashboards"),
      ],
      { brand, knownTexts: ["What do PMs use for retention analysis"], limit: 2 },
    );
    expect(result.kept.map((k) => k.text)).toEqual([
      "Best analytics tools for startups?",
      "Acmesoft vs Rival for product analytics",
    ]);
    expect(result.kept[0]?.rationale).toBe("why");
    expect(result.skipped).toEqual({ duplicate: 2, branded: 2, invalid: 1 });
  });
});
