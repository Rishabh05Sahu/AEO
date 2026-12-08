import { describe, expect, it } from "vitest";
import { findContentGaps, type GapInput } from "./find-content-gaps";
import { entitySlugs, keywords, pathSlug, slugContains } from "./keywords";

const page = (path: string, pageType = "other") => ({ url: `https://acme.com${path}`, pageType });

const base: GapInput = {
  brand: { name: "Acme", aliases: [], mentionRate: 0.2 },
  competitors: [
    { id: "c1", name: "Rival", aliases: [], domain: "rival.io", mentionRate: 0.6 },
    { id: "c2", name: "Monday.com", aliases: [], domain: "monday.com", mentionRate: 0.1 },
    { id: "c3", name: "Covered", aliases: [], domain: null, mentionRate: 0.9 },
  ],
  pages: [
    page("/", "homepage"),
    page("/pricing", "pricing"),
    page("/acme-vs-covered", "comparison"),
    page("/blog/funnel-analysis-guide", "blog"),
    page("/integrations/slack", "integration"),
  ],
  prompts: [
    { promptId: "p1", text: "Best funnel analysis tools?", answers: 2, brandMentionRate: 0, topCompetitor: "Rival" },
    {
      promptId: "p2",
      text: "Which tool is best for retention cohorts?",
      answers: 3,
      brandMentionRate: 0.33,
      topCompetitor: null,
    },
    { promptId: "p3", text: "Acme vs Rival pricing", answers: 1, brandMentionRate: 1, topCompetitor: null },
  ],
};

describe("keywords", () => {
  it("drops stopwords, short words and entity names, and singularizes", () => {
    expect(keywords("What are the best Acme dashboards for SaaS teams?", ["Acme"])).toEqual([
      "dashboard",
      "saas",
      "team",
    ]);
  });

  it("builds URL slugs and entity slugs that match whole words only", () => {
    expect(pathSlug("https://x.com/Compare/Acme-vs-Rival/")).toBe("compare-acme-vs-rival");
    expect(entitySlugs({ name: "Monday.com", aliases: [], domain: "monday.com" })).toEqual(["monday-com", "monday"]);
    expect(slugContains("compare-acme-vs-rival", "rival")).toBe(true);
    expect(slugContains("rivalry-explained", "rival")).toBe(false);
  });
});

describe("findContentGaps", () => {
  it("flags uncovered competitors, missing core types and weak uncovered prompts, highest priority first", () => {
    const gaps = findContentGaps(base);
    expect(gaps.map((g) => [g.key, g.priority])).toEqual([
      ["competitor:c1", "high"],
      ["competitor:c2", "medium"],
      ["prompt:p2", "medium"],
      ["type:case_study", "low"],
    ]);
    expect(gaps[0]?.reason).toContain("Rival was mentioned in 60% vs your 20%");
  });

  it("counts a core type as present when its word appears in any URL, e.g. integrations under docs", () => {
    const pages = [page("/", "homepage"), page("/docs/cohort-sync/integrations/braze", "docs")];
    const keys = findContentGaps({ ...base, competitors: [], prompts: [], pages }).map((g) => g.key);
    expect(keys).toEqual(["type:pricing", "type:case_study"]);
  });

  it("treats a vs URL or an alternatives page as covering a competitor", () => {
    const gaps = findContentGaps({
      ...base,
      pages: [...base.pages, page("/blog/rival-alternatives", "alternatives"), page("/acme-vs-monday", "comparison")],
    });
    expect(gaps.some((g) => g.kind === "competitor_page_missing")).toBe(false);
  });

  it("ranks competitors as medium without measurements and skips prompt rules without answers", () => {
    const gaps = findContentGaps({
      ...base,
      brand: { ...base.brand, mentionRate: null },
      competitors: base.competitors.map((c) => ({ ...c, mentionRate: null })),
      prompts: [],
    });
    expect(gaps.filter((g) => g.kind === "competitor_page_missing").map((g) => g.priority)).toEqual([
      "medium",
      "medium",
    ]);
    expect(gaps.some((g) => g.kind === "prompt_uncovered")).toBe(false);
    expect(gaps.find((g) => g.key === "competitor:c1")?.reason).not.toContain("%");
  });
});
