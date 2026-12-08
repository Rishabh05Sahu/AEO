import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnswerEngineError } from "../errors";
import { classifyGeminiError } from "./classify-error";
import { GeminiAdapter } from "./gemini-adapter";
import { normalizeGeminiResponse } from "./normalize";

const fixture = (name: string) => readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");

describe("normalizeGeminiResponse (real response, 2026-11-30)", () => {
  const answer = normalizeGeminiResponse(fixture("real-generate-content-response.json"));

  it("extracts the full answer text without citations", () => {
    expect(answer.text).toMatch(/^For B2B SaaS startups/);
    expect(answer.text.length).toBeGreaterThan(1000);
    expect(answer.citations).toEqual([]);
  });

  it("counts thinking tokens as output tokens", () => {
    expect(answer.usage).toEqual({ inputTokens: 19, outputTokens: 1499 + 1919, toolCalls: 0 });
  });

  it("excludes thought parts and flags answers that ended early", () => {
    const payload = JSON.stringify({
      candidates: [
        {
          finishReason: "MAX_TOKENS",
          content: { parts: [{ text: "internal reasoning", thought: true }, { text: "Partial answer" }] },
        },
      ],
    });
    expect(normalizeGeminiResponse(payload).text).toBe("Partial answer\n\n[Answer ended early: MAX_TOKENS]");
  });

  it("rejects responses without answer text", () => {
    const blocked = JSON.stringify({ candidates: [{ finishReason: "SAFETY", content: { parts: [] } }] });
    expect(() => normalizeGeminiResponse(blocked)).toThrow(/no answer \(SAFETY\)/);
    expect(() => normalizeGeminiResponse("not json")).toThrow(AnswerEngineError);
  });
});

describe("classifyGeminiError", () => {
  it("treats a real 404 as an invalid request", () => {
    expect(classifyGeminiError(404, fixture("real-error-not-found.json"))).toMatchObject({ kind: "invalid_request" });
  });

  it.each([
    [
      400,
      {
        error: {
          code: 400,
          message: "API key not valid.",
          status: "INVALID_ARGUMENT",
          details: [{ reason: "API_KEY_INVALID" }],
        },
      },
      "auth",
      false,
    ],
    [403, { error: { code: 403, message: "denied", status: "PERMISSION_DENIED" } }, "auth", false],
    [429, { error: { code: 429, message: "quota", status: "RESOURCE_EXHAUSTED" } }, "rate_limited", true],
    [503, { error: { code: 503, message: "overloaded", status: "UNAVAILABLE" } }, "unavailable", true],
  ])("classifies HTTP %i", (status, body, kind, retryable) => {
    const error = classifyGeminiError(status, JSON.stringify(body));
    expect(error.kind).toBe(kind);
    expect(error.retryable).toBe(retryable);
  });
});

describe("GeminiAdapter.runPrompt", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("calls generateContent without search grounding and keeps the payload untouched", async () => {
    const payload = fixture("real-generate-content-response.json");
    const fetchMock = vi.fn().mockResolvedValue(new Response(payload, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const raw = await new GeminiAdapter({ apiKey: "k", model: "gemini-2.5-flash" }).runPrompt({
      prompt: "best analytics tools",
      country: "US",
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    expect(typeof init.body).toBe("string");
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body).toEqual({ contents: [{ role: "user", parts: [{ text: "best analytics tools" }] }] });
    expect(body).not.toHaveProperty("tools");
    expect(raw).toMatchObject({
      engine: "gemini",
      collectionMethod: "api_model",
      model: "gemini-2.5-flash",
      providerResponseId: "HZQNa5e3I-nF694P69uBoQc",
      payload,
    });
  });
});
