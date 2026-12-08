import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AnswerEngineError } from "../errors";
import { GeminiClaimChecker } from "../gemini/gemini-claims";
import { buildClaimInstruction, parseClaimCheck } from "./instruction";

describe("claim instruction", () => {
  it("lists claims by id, numbers answer segments and limits judgements to the brand", () => {
    const text = buildClaimInstruction({
      brandName: "Acme",
      answerText: "Acme costs $59. Rival costs $49.",
      claims: [{ id: "C1", type: "pricing", text: "Acme costs $49." }],
    });
    expect(text).toContain("[C1] (pricing) Acme costs $49.");
    expect(text).toContain("[1] Acme costs $59.\n[2] Rival costs $49.");
    expect(text).toContain("Judge only statements the answer makes about Acme");
  });
});

describe("parseClaimCheck", () => {
  it("requires a known verdict", () => {
    expect(parseClaimCheck('{"judgements":[{"claimId":"C1","verdict":"contradicts","evidence":[1]}]}')).toHaveLength(1);
    expect(() => parseClaimCheck('{"judgements":[{"claimId":"C1","verdict":"maybe","evidence":[1]}]}')).toThrow(
      AnswerEngineError,
    );
  });

  it("parses a real Gemini response", () => {
    const checker = new GeminiClaimChecker({ apiKey: "unused", model: "gemini-2.5-flash" });
    const payload = readFileSync(new URL("../gemini/__fixtures__/real-claims-response.json", import.meta.url), "utf8");
    const parsed = checker.parse({
      engine: "gemini",
      model: "gemini-2.5-flash",
      collectionMethod: "api_model",
      providerResponseId: null,
      collectedAt: new Date(),
      payload,
    });
    expect(parsed.judgements.map((j) => j.verdict).sort()).toEqual(["contradicts", "supports", "supports", "supports"]);
  });
});
