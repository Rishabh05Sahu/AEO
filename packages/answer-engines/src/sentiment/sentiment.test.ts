import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AnswerEngineError } from "../errors";
import { GeminiSentimentAnalyzer } from "../gemini/gemini-sentiment";
import { buildSentimentInstruction, parseSentimentResults } from "./instruction";
import { MAX_ANALYZED_CHARS, segmentAnswer } from "./segments";

describe("segmentAnswer", () => {
  it("splits lines and sentences and drops Markdown emphasis and empty lines", () => {
    const answer = "### 1. Acme\n\n*   **Fast:** Live in a day. Teams love it.\n---\nRival (rival.io) is pricey.";
    expect(segmentAnswer(answer)).toEqual([
      "### 1. Acme",
      "Fast: Live in a day.",
      "Teams love it.",
      "Rival (rival.io) is pricey.",
    ]);
  });

  it("only reads the analyzed part of long answers", () => {
    const answer = `${"word ".repeat(MAX_ANALYZED_CHARS / 5)}\nLate sentence.`;
    expect(segmentAnswer(answer).join(" ")).not.toContain("Late sentence");
  });
});

describe("sentiment instruction", () => {
  it("lists entities with aliases and numbers the answer segments", () => {
    const text = buildSentimentInstruction({
      answerText: "Acme is simple. Rival is pricey.",
      entities: [
        { ref: "E1", name: "Acme", aliases: ["Acme Analytics"] },
        { ref: "E2", name: "Rival", aliases: [] },
      ],
    });
    expect(text).toContain("- E1: Acme (also called Acme Analytics)");
    expect(text).toContain("- E2: Rival\n");
    expect(text).toContain("[1] Acme is simple.\n[2] Rival is pricey.");
    expect(text).toContain("ignore your own knowledge");
  });
});

describe("parseSentimentResults", () => {
  it("accepts valid structured output", () => {
    const json = JSON.stringify({ results: [{ ref: "E1", label: "mixed", evidence: [2], descriptors: ["fine"] }] });
    expect(parseSentimentResults(json)).toEqual([{ ref: "E1", label: "mixed", evidence: [2], descriptors: ["fine"] }]);
  });

  it("rejects malformed output and unknown labels", () => {
    expect(() => parseSentimentResults("not json")).toThrow(AnswerEngineError);
    const bad = JSON.stringify({ results: [{ ref: "E1", label: "great", evidence: [1], descriptors: [] }] });
    expect(() => parseSentimentResults(bad)).toThrow(AnswerEngineError);
  });
});

describe("GeminiSentimentAnalyzer.parse", () => {
  it("parses a real structured response and its usage", () => {
    const analyzer = new GeminiSentimentAnalyzer({ apiKey: "unused", model: "gemini-2.5-flash" });
    const parsed = analyzer.parse({
      engine: "gemini",
      model: "gemini-2.5-flash",
      collectionMethod: "api_model",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: readFileSync(new URL("../gemini/__fixtures__/real-sentiment-response.json", import.meta.url), "utf8"),
    });
    expect(parsed.results.length).toBeGreaterThan(0);
    expect(parsed.results.every((r) => r.evidence.length > 0)).toBe(true);
    expect(parsed.usage.inputTokens).toBeGreaterThan(0);
  });
});

describe("segmentAnswer list markers", () => {
  it("keeps numbered headings whole but still splits sentences ending in numbers", () => {
    expect(segmentAnswer("### 1. Acme\nAcme costs $59. Rival costs $49.\n2) Plans vary. 3. Third")).toEqual([
      "### 1. Acme",
      "Acme costs $59.",
      "Rival costs $49.",
      "2) Plans vary.",
      "3. Third",
    ]);
  });
});

describe("ANSWER_ENGINES allowlist", () => {
  it("keeps only the listed engines; unset keeps all", async () => {
    const { restrictTo } = await import("../registry");
    const engines = new Map([
      ["gemini", {}],
      ["fixture", {}],
    ]) as unknown as Parameters<typeof restrictTo>[0];
    expect([...restrictTo(engines, "fixture").keys()]).toEqual(["fixture"]);
    expect([...restrictTo(engines, " ").keys()]).toEqual(["gemini", "fixture"]);
    expect([...restrictTo(engines, undefined).keys()]).toEqual(["gemini", "fixture"]);
  });
});
