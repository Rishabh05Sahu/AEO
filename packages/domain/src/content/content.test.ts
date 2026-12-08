import { describe, expect, it } from "vitest";
import { blocksToMarkdown, markdownToHtml, parseMarkdown } from "./markdown";
import { scoreContent } from "./score";
import { unsupportedNumbers } from "./verify-numbers";

describe("markdown", () => {
  it("renders the supported subset and escapes everything else", () => {
    const html = markdownToHtml(
      "## Pricing <script>\n\nAcme **Pro** costs *$49*. See [plans](https://acme.com/pricing) or [x](javascript:alert(1)).\n\n- One\n- Two\n\n1. First\n2. Second\n\n> Quote",
    );
    expect(html).toBe(
      [
        "<h2>Pricing &lt;script&gt;</h2>",
        '<p>Acme <strong>Pro</strong> costs <em>$49</em>. See <a href="https://acme.com/pricing">plans</a> or [x](javascript:alert(1)).</p>',
        "<ul><li>One</li><li>Two</li></ul>",
        "<ol><li>First</li><li>Second</li></ol>",
        "<blockquote><p>Quote</p></blockquote>",
      ].join("\n"),
    );
  });

  it("does not let a link target break out of the attribute", () => {
    expect(markdownToHtml('[a](https://x.com/"onmouseover="alert(1))')).not.toContain('"onmouseover');
  });

  it("turns generated blocks into Markdown that parses back to the same structure", () => {
    const md = blocksToMarkdown([
      { type: "p", text: "Intro.", cites: [] },
      { type: "h2", text: "Plans", cites: [] },
      { type: "li", text: "Pro: $49", cites: ["C1"] },
      { type: "li", text: "Team: $99", cites: ["C2"] },
      { type: "h3", text: "Why?", cites: [] },
    ]);
    expect(md).toBe("Intro.\n\n## Plans\n\n- Pro: $49\n- Team: $99\n\n### Why?\n");
    expect(parseMarkdown(md).map((n) => n.type)).toEqual(["paragraph", "heading", "list", "heading"]);
  });
});

describe("unsupportedNumbers", () => {
  it("flags sentences whose numbers no evidence contains, ignoring list markers and headings", () => {
    const body =
      "## 1. Pricing\n\nAcme Pro costs $49 per month. It has 99.9% uptime.\n\n1. Saves 30% of time\n- Founded in 2019";
    expect(unsupportedNumbers(body, ["Acme Pro costs $49 per month."])).toEqual([
      { excerpt: "It has 99.9% uptime.", numbers: ["99.9"] },
      { excerpt: "Saves 30% of time", numbers: ["30"] },
      { excerpt: "Founded in 2019", numbers: ["2019"] },
    ]);
  });
});

describe("scoreContent", () => {
  const body = [
    "Acme is an analytics tool for startups. It tracks product usage, funnels and retention so small teams can see what users do, and it costs $49 per month on the Pro plan.",
    "## Pricing",
    "Acme Pro costs $49 per month. See [pricing](https://www.acme.com/pricing).",
    "## Features",
    "Funnels and retention.",
    "## Frequently asked questions",
    "### How much does Acme cost?",
    "$49 per month.",
    "### Is there a free plan?",
    "Yes.",
    "### Who is it for?",
    "Startups.",
  ].join("\n\n");

  it("reports each check with what it measured", () => {
    const result = scoreContent({
      body,
      metaDescription: "Acme pricing, features and answers to common questions for startup teams.",
      type: "faq",
      questions: ["How much does Acme cost?", "Does Acme integrate with Slack?"],
      brandDomain: "acme.com",
      flagCount: 0,
    });
    const passed = Object.fromEntries(result.checks.map((c) => [c.id, c.passed]));
    expect(passed).toEqual({
      answer_first: true,
      headings: true,
      faq: true,
      coverage: false,
      length: false,
      meta: true,
      internal_links: true,
      facts: true,
    });
    expect(result.checks.find((c) => c.id === "coverage")?.detail).toBe(
      "1 of 2 target questions covered (60% of their key words present).",
    );
    expect(result.score).toBe(65);
  });
});

describe("numbers inside names", () => {
  it("does not treat B2B or GPT4 as numbers", () => {
    expect(unsupportedNumbers("Built for B2B teams using GPT4, it is 10x faster.", [])).toEqual([
      { excerpt: "Built for B2B teams using GPT4, it is 10x faster.", numbers: ["10"] },
    ]);
  });
});
