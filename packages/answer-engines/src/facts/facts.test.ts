import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AnswerEngineError } from "../errors";
import { GeminiFactExtractor } from "../gemini/gemini-facts";
import { buildFactInstruction, parseFacts } from "./instruction";

describe("fact instruction", () => {
  it("numbers the page lines and forbids outside knowledge", () => {
    const text = buildFactInstruction({ competitorName: "Rival", lines: ["Features", "Funnel analysis"] });
    expect(text).toContain("[1] Features\n[2] Funnel analysis");
    expect(text).toContain("do not add anything from your own knowledge");
  });
});

describe("parseFacts", () => {
  it("accepts kinds and line numbers and rejects unknown kinds", () => {
    expect(parseFacts('{"facts":[{"kind":"integration","line":4,"name":"Slack"}]}')).toEqual([
      { kind: "integration", line: 4, name: "Slack" },
    ]);
    expect(() => parseFacts('{"facts":[{"kind":"price","line":4,"name":"$5"}]}')).toThrow(AnswerEngineError);
  });

  it("parses a real Gemini response (posthog.com/product-analytics)", () => {
    const extractor = new GeminiFactExtractor({ apiKey: "unused", model: "gemini-2.5-flash" });
    const payload = readFileSync(new URL("../gemini/__fixtures__/real-facts-response.json", import.meta.url), "utf8");
    const parsed = extractor.parse({
      engine: "gemini",
      model: "gemini-2.5-flash",
      collectionMethod: "api_model",
      providerResponseId: null,
      collectedAt: new Date(),
      payload,
    });
    expect(parsed.facts.some((f) => f.kind === "feature")).toBe(true);
    expect(parsed.facts.some((f) => f.kind === "integration")).toBe(true);
  });
});
