import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AnswerEngineError } from "../errors";
import { GeminiEntityExtractor } from "../gemini/gemini-entities";
import { buildEntityInstruction, parseEntities } from "./instruction";

describe("entity instruction", () => {
  it("numbers segments, lists tracked companies to skip and states the need to judge against", () => {
    const text = buildEntityInstruction({
      answerText: "Try Heap. Excel works too.",
      known: ["Acme", "Rival"],
      category: "product analytics",
    });
    expect(text).toContain("Skip these already-tracked companies: Acme, Rival.");
    expect(text).toContain("for what product analytics does");
    expect(text).toContain("[1] Try Heap.\n[2] Excel works too.");
  });
});

describe("parseEntities", () => {
  it("requires the competes judgement", () => {
    expect(parseEntities('{"entities":[{"name":"Heap","evidence":[1],"competes":true}]}')).toEqual([
      { name: "Heap", evidence: [1], competes: true },
    ]);
    expect(() => parseEntities('{"entities":[{"name":"Heap","evidence":[1]}]}')).toThrow(AnswerEngineError);
  });

  it("parses a real Gemini response", () => {
    const extractor = new GeminiEntityExtractor({ apiKey: "unused", model: "gemini-2.5-flash" });
    const payload = readFileSync(
      new URL("../gemini/__fixtures__/real-entities-response.json", import.meta.url),
      "utf8",
    );
    const parsed = extractor.parse({
      engine: "gemini",
      model: "gemini-2.5-flash",
      collectionMethod: "api_model",
      providerResponseId: null,
      collectedAt: new Date(),
      payload,
    });
    expect(parsed.entities.length).toBeGreaterThan(5);
    expect(parsed.entities.some((e) => e.name === "Excel" && !e.competes)).toBe(true);
  });
});
