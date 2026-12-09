import { describe, expect, it } from "vitest";
import { buildSearchDemand } from "./demand";
import { pickSite } from "./search-console";

const q = (query: string, impressions: number, clicks = 0) => ({ query, impressions, clicks, position: 5 });

describe("search demand (A6)", () => {
  it("matches searches whose distinctive words all appear in the prompt, leaving branded ones out", () => {
    const result = buildSearchDemand({
      prompts: [
        { id: "p1", text: "What are the best oversized cotton t-shirts for men in India?" },
        { id: "p2", text: "Which brand has the best linen shirts for summer?" },
      ],
      queries: [
        q("oversized cotton shirts", 900, 40),
        q("oversized shirts men", 300, 10),
        q("snitch oversized shirts", 5000, 800),
        q("linen shirts summer", 200, 5),
        q("cargo pants", 700),
        q("best", 100),
      ],
      brandTerms: ["Snitch"],
    });
    expect(result.prompts.map((p) => [p.promptId, p.impressions, p.clicks, p.queries])).toEqual([
      ["p1", 1200, 50, 2],
      ["p2", 200, 5, 1],
    ]);
    expect(result.prompts[0]!.topQueries.map((t) => t.query)).toEqual([
      "oversized cotton shirts",
      "oversized shirts men",
    ]);
    expect(result.brandedImpressions).toBe(5000);
    expect(result.untracked.map((u) => u.query)).toEqual(["cargo pants"]);
    expect(result.totalImpressions).toBe(7200);
  });

  it("picks the domain property, then a URL-prefix property", () => {
    expect(pickSite(["https://www.acme.com/", "sc-domain:acme.com"], "acme.com")).toBe("sc-domain:acme.com");
    expect(pickSite(["https://blog.other.com/", "https://www.acme.com/"], "www.acme.com")).toBe(
      "https://www.acme.com/",
    );
    expect(pickSite(["sc-domain:other.com"], "acme.com")).toBeNull();
  });
});
