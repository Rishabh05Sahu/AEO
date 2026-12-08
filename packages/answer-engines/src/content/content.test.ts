import { describe, expect, it } from "vitest";
import { AnswerEngineError } from "../errors";
import { buildContentInstruction, parseContent } from "./instruction";

describe("content instruction", () => {
  it("includes the brief and numbered evidence, and forbids facts outside it", () => {
    const text = buildContentInstruction({
      brandName: "Acme",
      contentType: "faq",
      title: "Acme pricing FAQ",
      audience: "startup founders",
      targetQuestions: ["How much does Acme cost?"],
      outline: [],
      evidence: [{ id: "C1", text: "Acme Pro costs $49 per month." }],
    });
    expect(text).toContain("an FAQ page");
    expect(text).toContain("Audience: startup founders.");
    expect(text).toContain("- How much does Acme cost?");
    expect(text).toContain("[C1] Acme Pro costs $49 per month.");
    expect(text).toContain("Do not state any number, price or percentage that is not in the cited evidence.");
    expect(text).not.toContain("Use these h2 sections");
  });
});

describe("parseContent", () => {
  it("accepts known block types only", () => {
    expect(parseContent('{"metaDescription":"m","blocks":[{"type":"p","text":"Hi","cites":[]}]}').blocks).toHaveLength(
      1,
    );
    expect(() => parseContent('{"metaDescription":"m","blocks":[{"type":"h1","text":"Hi","cites":[]}]}')).toThrow(
      AnswerEngineError,
    );
    expect(() => parseContent('{"metaDescription":"m","blocks":[]}')).toThrow(AnswerEngineError);
  });
});

describe("GeminiContentWriter.parse", () => {
  it("parses a real Gemini draft (2026-12-02) whose blocks cite only known evidence", async () => {
    const { readFileSync } = await import("node:fs");
    const { GeminiContentWriter } = await import("../gemini/gemini-content");
    const writer = new GeminiContentWriter({ apiKey: "unused", model: "gemini-2.5-flash" });
    const parsed = writer.parse({
      engine: "gemini",
      model: "gemini-2.5-flash",
      collectionMethod: "api_model",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: readFileSync(new URL("../gemini/__fixtures__/real-content-response.json", import.meta.url), "utf8"),
    });
    expect(parsed.blocks.length).toBeGreaterThan(3);
    expect(parsed.blocks.flatMap((b) => b.cites).every((c) => /^C[1-5]$/.test(c))).toBe(true);
    expect(parsed.metaDescription.length).toBeLessThanOrEqual(160);
  });
});
