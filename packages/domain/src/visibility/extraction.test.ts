import { describe, expect, it } from "vitest";
import { classifyCitations, extractMentions, type TrackedEntity } from "./extraction";

const entities: TrackedEntity[] = [
  { competitorId: null, name: "Acme", aliases: ["Acme Analytics"], domain: "acme.com" },
  { competitorId: "c-rival", name: "Rival", aliases: [], domain: "rival.io" },
  { competitorId: "c-absent", name: "Ghost", aliases: [], domain: null },
];

describe("extractMentions", () => {
  it("orders entities by first appearance and counts occurrences across names and domains", () => {
    const text = "Rival is popular. Acme Analytics (acme.com) is cheaper than Rival. Try acme.";
    expect(extractMentions(text, entities)).toEqual([
      {
        competitorId: "c-rival",
        entityName: "Rival",
        position: 1,
        firstOffset: 0,
        occurrences: 2,
        matchedText: "Rival",
      },
      // Overlapping terms count once: "Acme Analytics", "acme.com" and the trailing "acme".
      {
        competitorId: null,
        entityName: "Acme",
        position: 2,
        firstOffset: 18,
        occurrences: 3,
        matchedText: "Acme Analytics",
      },
    ]);
  });

  it("does not match inside other words", () => {
    expect(extractMentions("Acmesoft and Rivalry are unrelated.", entities)).toEqual([]);
  });

  it("is case-insensitive and unicode-aware at boundaries", () => {
    expect(extractMentions("Évaluez ACME, puis rival.", entities).map((m) => m.entityName)).toEqual(["Acme", "Rival"]);
  });

  it("finds names inside text without spaces (Japanese, Chinese, Thai) and in other scripts (A7)", () => {
    expect(extractMentions("おすすめはAcmeとRivalです。", entities).map((m) => m.entityName)).toEqual([
      "Acme",
      "Rival",
    ]);
    expect(extractMentions("我推荐使用Acme的工具", entities).map((m) => m.entityName)).toEqual(["Acme"]);
    expect(extractMentions("แนะนำAcmeครับ", entities).map((m) => m.entityName)).toEqual(["Acme"]);
    const hindi: TrackedEntity[] = [{ competitorId: null, name: "एक्मे", aliases: [], domain: null }];
    expect(extractMentions("सबसे अच्छा एक्मे है", hindi)).toHaveLength(1);
    // A Devanagari vowel sign continues the word: no match.
    expect(extractMentions("एक्मेी", hindi)).toEqual([]);
    expect(extractMentions("xAcme and Acme2", entities)).toEqual([]);
  });
});

describe("classifyCitations", () => {
  it("attributes citations to the brand, a competitor or other, including subdomains", () => {
    const result = classifyCitations(
      [
        { url: "https://www.acme.com/pricing", title: "Pricing", inline: true },
        { url: "https://blog.rival.io/post", title: null, inline: false },
        { url: "https://g2.com/categories/analytics", title: "G2", inline: true },
        { url: "not a url", title: null, inline: true },
      ],
      "acme.com",
      [{ id: "c-rival", domain: "rival.io" }],
    );
    expect(
      result.map(({ domain, owner, competitorId, position }) => ({ domain, owner, competitorId, position })),
    ).toEqual([
      { domain: "acme.com", owner: "brand", competitorId: null, position: 1 },
      { domain: "blog.rival.io", owner: "competitor", competitorId: "c-rival", position: 2 },
      { domain: "g2.com", owner: "other", competitorId: null, position: 3 },
    ]);
  });

  it("does not treat look-alike domains as the brand", () => {
    const [citation] = classifyCitations([{ url: "https://notacme.com/x", title: null, inline: true }], "acme.com", []);
    expect(citation?.owner).toBe("other");
  });
});
