import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnswerEngineError } from "../errors";
import { FixtureSuggester } from "../fixture/fixture-suggester";
import { GeminiSuggester } from "../gemini/gemini-suggester";
import { buildSuggestionInstruction, parseProposedPrompts } from "./instruction";
import type { SuggestionRequest } from "./types";

const realPayload = readFileSync(
  new URL("../gemini/__fixtures__/real-suggestions-response.json", import.meta.url),
  "utf8",
);

const request: SuggestionRequest = {
  brandName: "Mixpanel",
  category: "product analytics for B2B SaaS companies",
  competitors: ["Amplitude", "PostHog"],
  existingPrompts: ["best product analytics tools for B2B SaaS startups"],
  country: "US",
  count: 8,
};

describe("buildSuggestionInstruction", () => {
  it("names the category, competitors and market, and forbids the brand name", () => {
    const text = buildSuggestionInstruction(request);
    expect(text).toContain("Product category: product analytics for B2B SaaS companies");
    expect(text).toContain("Known competitors: Amplitude, PostHog");
    expect(text).toContain("Buyer market (ISO country): US");
    expect(text).toContain('Never mention "Mixpanel"');
    expect(text).toContain("- best product analytics tools for B2B SaaS startups");
    expect(text).toContain("may only name the known competitors");
    expect(text).toContain("Do not claim how often");
    expect(text).toContain("Write every question in English");
  });

  it("asks for questions in the prompt language, rationales in English (A7)", () => {
    const text = buildSuggestionInstruction({ ...request, country: "IN", language: "Hindi" });
    expect(text).toContain("Question language: Hindi");
    expect(text).toContain("Write every question in Hindi");
    expect(text).toContain("Write the rationales in English.");
  });

  it("omits the existing-questions section when there are none", () => {
    const text = buildSuggestionInstruction({ ...request, competitors: [], existingPrompts: [] });
    expect(text).toContain("Known competitors: none listed");
    expect(text).toContain("do not write comparison or alternatives questions");
    expect(text).not.toContain("Do not repeat");
  });
});

describe("parseProposedPrompts", () => {
  it("rejects malformed or off-schema output", () => {
    expect(() => parseProposedPrompts("not json")).toThrow(AnswerEngineError);
    const badIntent = JSON.stringify({ prompts: [{ text: "x", intent: "popular", rationale: "" }] });
    expect(() => parseProposedPrompts(badIntent)).toThrow(/malformed/);
  });
});

describe("GeminiSuggester (real response, 2026-12-01)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("parses the structured suggestions and token usage", () => {
    const parsed = new GeminiSuggester({ apiKey: "k", model: "gemini-2.5-flash" }).parse({
      engine: "gemini",
      model: "gemini-2.5-flash",
      collectionMethod: "api_model",
      providerResponseId: null,
      collectedAt: new Date(),
      payload: realPayload,
    });
    expect(parsed.prompts).toHaveLength(8);
    expect(new Set(parsed.prompts.map((p) => p.intent))).toEqual(
      new Set(["category", "problem", "use_case", "comparison", "alternatives"]),
    );
    expect(parsed.prompts.some((p) => /mixpanel/i.test(p.text))).toBe(false);
    expect(parsed.usage).toEqual({ inputTokens: 242, outputTokens: 398 });
  });

  it("requests JSON output without search grounding", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(realPayload, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const raw = await new GeminiSuggester({ apiKey: "k", model: "gemini-2.5-flash" }).suggest(request);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body).not.toHaveProperty("tools");
    expect(body.generationConfig).toMatchObject({ responseMimeType: "application/json" });
    expect(raw).toMatchObject({ engine: "gemini", collectionMethod: "api_model", payload: realPayload });
  });
});

describe("FixtureSuggester", () => {
  it("round-trips synthetic suggestions", async () => {
    const suggester = new FixtureSuggester();
    const parsed = suggester.parse(await suggester.suggest(request));
    expect(parsed.prompts.map((p) => p.intent)).toEqual(["category", "use_case"]);
  });
});
