import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnswerEngineError } from "../errors";
import { classifyOpenAiError } from "./classify-error";
import { normalizeOpenAiResponse } from "./normalize";
import { OpenAiAdapter } from "./openai-adapter";

const fixture = (name: string) => readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");

describe("normalizeOpenAiResponse (synthetic fixture)", () => {
  const answer = normalizeOpenAiResponse(fixture("synthetic-web-search-response.json"));

  it("extracts the answer text", () => {
    expect(answer.text).toBe(
      "Top picks: 1. Rival Insights is popular with startups. 2. Acme Analytics offers strong funnels.",
    );
  });

  it("separates inline citations from consulted sources, strips utm params and dedupes", () => {
    expect(answer.citations).toEqual([
      { url: "https://www.examplereview.com/analytics-tools", title: "Analytics tools review", inline: true },
      { url: "https://acme-analytics.example/pricing", title: "Acme pricing", inline: true },
      { url: "https://blog.rival.example/compare", title: null, inline: false },
    ]);
  });

  it("reports search queries and usage", () => {
    expect(answer.searchQueries).toEqual(["best product analytics tools b2b saas"]);
    expect(answer.usage).toEqual({ inputTokens: 1200, outputTokens: 180, toolCalls: 2 });
  });

  it("rejects payloads that are not a Responses object", () => {
    expect(() => normalizeOpenAiResponse("{}")).toThrow(AnswerEngineError);
    expect(() => normalizeOpenAiResponse("not json")).toThrow(AnswerEngineError);
  });
});

describe("classifyOpenAiError", () => {
  it("treats the real credit-exhausted response as a non-retryable quota error", () => {
    const error = classifyOpenAiError(429, fixture("error-credit-exhausted.json"));
    expect(error).toMatchObject({ kind: "quota", providerCode: "credit_balance_exhausted" });
    expect(error.retryable).toBe(false);
  });

  it.each([
    [401, "{}", "auth", false],
    [
      429,
      JSON.stringify({ error: { message: "slow down", code: "slow_down", type: "rate_limit_error" } }),
      "rate_limited",
      true,
    ],
    [503, "<html>overloaded</html>", "unavailable", true],
    [400, JSON.stringify({ error: { message: "bad", type: "invalid_request_error" } }), "invalid_request", false],
  ])("classifies HTTP %i", (status, body, kind, retryable) => {
    const error = classifyOpenAiError(status, body);
    expect(error.kind).toBe(kind);
    expect(error.retryable).toBe(retryable);
  });
});

describe("OpenAiAdapter.runPrompt", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends a web-search request with location and returns the untouched payload", async () => {
    const payload = fixture("synthetic-web-search-response.json");
    const fetchMock = vi.fn().mockResolvedValue(new Response(payload, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new OpenAiAdapter({ apiKey: "test-key", model: "gpt-5.4-mini" });
    const raw = await adapter.runPrompt({ prompt: "best analytics tools", country: "GB" });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(typeof init.body).toBe("string");
    expect(JSON.parse(init.body as string)).toMatchObject({
      model: "gpt-5.4-mini",
      input: "best analytics tools",
      tools: [{ type: "web_search", user_location: { type: "approximate", country: "GB" } }],
      include: ["web_search_call.action.sources"],
    });
    expect(raw).toMatchObject({
      engine: "openai",
      collectionMethod: "api_search_grounded",
      model: "gpt-5.4-mini-2026-03-17",
      providerResponseId: "resp_synthetic_001",
      payload,
    });
  });

  it("raises a classified error for HTTP failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(fixture("error-credit-exhausted.json"), { status: 429 })),
    );
    const adapter = new OpenAiAdapter({ apiKey: "k", model: "m" });
    await expect(adapter.runPrompt({ prompt: "x", country: "US" })).rejects.toMatchObject({ kind: "quota" });
  });
});
