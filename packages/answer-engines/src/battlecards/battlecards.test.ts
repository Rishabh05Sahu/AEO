import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AnswerEngineError } from "../errors";
import { GeminiBattlecardWriter } from "../gemini/gemini-battlecard";
import { buildBattlecardInstruction, parseBattlecard } from "./instruction";

describe("battlecard instruction", () => {
  it("lists evidence by id and forbids outside knowledge and unsupported numbers", () => {
    const text = buildBattlecardInstruction({
      brandName: "Acme",
      competitorName: "Rival",
      evidence: [{ id: "E1", text: "Rival was mentioned in 62% of answers." }],
    });
    expect(text).toContain("[E1] Rival was mentioned in 62% of answers.");
    expect(text).toContain("Use ONLY the numbered evidence below");
    expect(text).toContain("Do not state any number, price or percentage that is not in the cited evidence");
  });
});

describe("parseBattlecard", () => {
  it("requires known sections and citations", () => {
    expect(parseBattlecard('{"bullets":[{"section":"pricing","text":"Pro is $49.","cites":["E2"]}]}')).toHaveLength(1);
    expect(() => parseBattlecard('{"bullets":[{"section":"gossip","text":"x","cites":[]}]}')).toThrow(
      AnswerEngineError,
    );
  });

  it("parses a real Gemini response", () => {
    const writer = new GeminiBattlecardWriter({ apiKey: "unused", model: "gemini-2.5-flash" });
    const payload = readFileSync(
      new URL("../gemini/__fixtures__/real-battlecard-response.json", import.meta.url),
      "utf8",
    );
    const parsed = writer.parse({
      engine: "gemini",
      model: "gemini-2.5-flash",
      collectionMethod: "api_model",
      providerResponseId: null,
      collectedAt: new Date(),
      payload,
    });
    expect(parsed.bullets.length).toBeGreaterThan(5);
    expect(parsed.bullets.every((b) => b.cites.length > 0)).toBe(true);
  });
});
