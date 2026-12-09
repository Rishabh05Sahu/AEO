import { describe, expect, it } from "vitest";
import { AnswerEngineError } from "../errors";
import { PerplexityAdapter } from "../perplexity/perplexity-adapter";
import { ClaudeAdapter } from "./anthropic-adapter";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "request-id": "req_1" },
  });

/** Synthetic Messages API responses in the documented shape (not recorded from the live API). */
const usage = { input_tokens: 1200, output_tokens: 300, server_tool_use: { web_search_requests: 1 } };
const paused = {
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-opus-5-5",
  stop_reason: "pause_turn",
  content: [
    {
      type: "server_tool_use",
      id: "srvtoolu_1",
      name: "web_search",
      input: { query: "best oversized t-shirts India" },
    },
    {
      type: "web_search_tool_result",
      tool_use_id: "srvtoolu_1",
      content: [
        {
          type: "web_search_result",
          url: "https://snitch.com/tees?utm_source=x",
          title: "Snitch tees",
          encrypted_content: "e",
          page_age: null,
        },
        {
          type: "web_search_result",
          url: "https://rival.in/tees",
          title: "Rival",
          encrypted_content: "e",
          page_age: null,
        },
      ],
    },
  ],
  usage,
};
const done = {
  ...paused,
  id: "msg_2",
  stop_reason: "end_turn",
  content: [
    { type: "text", text: "Popular picks include " },
    {
      type: "text",
      text: "Snitch",
      citations: [
        {
          type: "web_search_result_location",
          url: "https://snitch.com/tees",
          title: "Snitch tees",
          cited_text: "…",
          encrypted_index: "i",
        },
      ],
    },
    { type: "text", text: " and Rival." },
  ],
};

describe("Claude adapter", () => {
  it("resumes a paused search turn and normalizes text, citations and queries", async () => {
    const bodies: Record<string, unknown>[] = [];
    let call = 0;
    const adapter = new ClaudeAdapter({
      apiKey: "sk-ant-test",
      model: "claude-opus-5-5",
      fetch: (_url, init) => {
        bodies.push(JSON.parse(init?.body as string) as Record<string, unknown>);
        return Promise.resolve(json(200, call++ === 0 ? paused : done));
      },
    });
    const raw = await adapter.runPrompt({ prompt: "Best oversized t-shirts?", country: "IN" });
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toMatchObject({
      model: "claude-opus-5-5",
      fallbacks: "default",
      tools: [
        { type: "web_search_20260209", name: "web_search", user_location: { type: "approximate", country: "IN" } },
      ],
    });
    // The continuation resends the paused assistant turn and adds no user message.
    expect((bodies[1]!.messages as unknown[]).length).toBe(2);
    expect(raw).toMatchObject({ engine: "anthropic", model: "claude-opus-5-5", providerResponseId: "msg_2" });

    const answer = adapter.normalize(raw);
    expect(answer.text).toBe("Popular picks include Snitch and Rival.");
    expect(answer.citations).toEqual([
      { url: "https://snitch.com/tees", title: "Snitch tees", inline: true },
      { url: "https://rival.in/tees", title: "Rival", inline: false },
    ]);
    expect(answer.searchQueries).toEqual(["best oversized t-shirts India"]);
    expect(answer.usage).toEqual({ inputTokens: 2400, outputTokens: 600, toolCalls: 2 });
  });

  it("classifies auth, billing, rate limits and refusals", async () => {
    const run = (status: number, body: unknown) =>
      new ClaudeAdapter({ apiKey: "k", model: "m", fetch: () => Promise.resolve(json(status, body)) })
        .runPrompt({ prompt: "p", country: "US" })
        .then(
          () => new AnswerEngineError("invalid_response", "expected a failure"),
          (e: unknown) => e as AnswerEngineError,
        );
    const err = (type: string, message: string) => ({ type: "error", error: { type, message } });
    expect((await run(401, err("authentication_error", "invalid x-api-key"))).kind).toBe("auth");
    expect((await run(400, err("invalid_request_error", "Your credit balance is too low"))).kind).toBe("quota");
    expect((await run(429, err("rate_limit_error", "slow down"))).kind).toBe("rate_limited");
    expect((await run(529, err("overloaded_error", "Overloaded"))).retryable).toBe(true);
    const refused = await run(200, { ...done, stop_reason: "refusal", content: [] });
    expect(refused).toMatchObject({ kind: "invalid_request", providerCode: "refusal" });
  });
});

describe("Perplexity adapter", () => {
  it("marks numbered citations the answer refers to as inline", async () => {
    let sent: Record<string, unknown> = {};
    const adapter = new PerplexityAdapter({
      apiKey: "pplx-test",
      model: "sonar",
      fetch: (_url, init) => {
        sent = JSON.parse(init?.body as string) as Record<string, unknown>;
        return Promise.resolve(
          json(200, {
            id: "p1",
            model: "sonar",
            choices: [{ message: { role: "assistant", content: "Snitch is popular [1]." } }],
            citations: ["https://snitch.com/?utm_medium=x", "https://rival.in/"],
            search_results: [
              { url: "https://snitch.com/", title: "Snitch" },
              { url: "https://blog.example/", title: "Blog" },
            ],
            usage: { prompt_tokens: 10, completion_tokens: 20 },
          }),
        );
      },
    });
    const raw = await adapter.runPrompt({ prompt: "Best tees?", country: "IN" });
    expect(sent).toMatchObject({ model: "sonar", web_search_options: { user_location: { country: "IN" } } });
    expect(adapter.normalize(raw).citations).toEqual([
      { url: "https://snitch.com/", title: "Snitch", inline: true },
      { url: "https://rival.in/", title: null, inline: false },
      { url: "https://blog.example/", title: "Blog", inline: false },
    ]);
    const failed = await new PerplexityAdapter({
      apiKey: "k",
      model: "sonar",
      fetch: () => Promise.resolve(json(401, {})),
    })
      .runPrompt({ prompt: "p", country: "US" })
      .then(
        () => new AnswerEngineError("invalid_response", "expected a failure"),
        (e: unknown) => e as AnswerEngineError,
      );
    expect(failed.kind).toBe("auth");
  });
});
