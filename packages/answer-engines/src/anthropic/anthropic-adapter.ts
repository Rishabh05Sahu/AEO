import Anthropic from "@anthropic-ai/sdk";
import { AnswerEngineError } from "../errors";
import type { AnswerEngineAdapter, EngineCapabilities, PromptRunInput, RawAnswer } from "../types";
import { normalizeClaudeResponse } from "./normalize";

export interface ClaudeAdapterOptions {
  apiKey: string;
  model: string;
  /** Test hook: the HTTP client the SDK uses. */
  fetch?: typeof fetch;
}

const CAPABILITIES: EngineCapabilities = {
  engine: "anthropic",
  label: "Claude (web search)",
  collectionMethod: "api_search_grounded",
  supportsCitations: true,
  supportsLocation: true,
  provenanceNote:
    "Collected through the Claude API with its web search tool. Results approximate, but are not identical to, answers in the Claude app.",
};

/** Server-side search loops can pause; resume a bounded number of times. */
const MAX_CONTINUATIONS = 3;
const REQUEST_TIMEOUT_MS = 180_000;

/** Maps SDK errors to the adapter contract: billing and auth are never retried. */
function classify(error: unknown): AnswerEngineError {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError)
    return new AnswerEngineError("auth", `Claude API rejected the key: ${error.message}`, String(error.status));
  if (error instanceof Anthropic.RateLimitError) return new AnswerEngineError("rate_limited", error.message, "429");
  if (error instanceof Anthropic.BadRequestError) {
    // The API reports an exhausted credit balance as a 400 invalid_request_error.
    const quota = /credit balance|billing/i.test(error.message);
    return new AnswerEngineError(quota ? "quota" : "invalid_request", error.message, "400");
  }
  if (error instanceof Anthropic.InternalServerError || error instanceof Anthropic.APIConnectionError)
    return new AnswerEngineError("unavailable", error.message);
  if (error instanceof Anthropic.APIError)
    return new AnswerEngineError(
      error.status && error.status >= 500 ? "unavailable" : "invalid_request",
      error.message,
    );
  return new AnswerEngineError("unavailable", error instanceof Error ? error.message : String(error));
}

/**
 * Claude Messages API with the server-side web search tool: one search-grounded answer per prompt.
 * Refusal fallbacks are on ("default" routing), so a declined request is answered by the fallback
 * model; the stored model is the one that actually served the answer.
 */
export class ClaudeAdapter implements AnswerEngineAdapter {
  readonly capabilities = CAPABILITIES;
  private readonly client: Anthropic;

  constructor(private readonly options: ClaudeAdapterOptions) {
    this.client = new Anthropic({
      apiKey: options.apiKey,
      maxRetries: 1,
      timeout: REQUEST_TIMEOUT_MS,
      ...(options.fetch ? { fetch: options.fetch, maxRetries: 0 } : {}),
    });
  }

  async runPrompt(input: PromptRunInput, signal?: AbortSignal): Promise<RawAnswer> {
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: input.prompt }];
    const content: Anthropic.Beta.BetaContentBlock[] = [];
    const usage = { input_tokens: 0, output_tokens: 0, web_search_requests: 0 };
    let last: Anthropic.Beta.BetaMessage | undefined;
    try {
      for (let i = 0; i <= MAX_CONTINUATIONS; i++) {
        last = await this.client.beta.messages.create(
          {
            model: this.options.model,
            max_tokens: 16000,
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            tools: [
              {
                type: "web_search_20260209",
                name: "web_search",
                max_uses: 5,
                user_location: { type: "approximate", country: input.country },
              },
            ],
            messages,
          },
          { signal },
        );
        content.push(...last.content);
        usage.input_tokens += last.usage.input_tokens;
        usage.output_tokens += last.usage.output_tokens;
        usage.web_search_requests += last.usage.server_tool_use?.web_search_requests ?? 0;
        if (last.stop_reason !== "pause_turn") break;
        // Resume: resend the conversation with the paused assistant turn; no extra user message.
        messages.splice(1, messages.length - 1, { role: "assistant", content: [...content] });
      }
    } catch (error) {
      throw classify(error);
    }
    if (!last) throw new AnswerEngineError("invalid_response", "Claude returned no message");
    if (last.stop_reason === "refusal")
      throw new AnswerEngineError("invalid_request", "Claude declined to answer this prompt", "refusal");
    return {
      engine: CAPABILITIES.engine,
      model: last.model,
      collectionMethod: CAPABILITIES.collectionMethod,
      providerResponseId: last.id,
      collectedAt: new Date(),
      payload: JSON.stringify({ id: last.id, model: last.model, stop_reason: last.stop_reason, content, usage }),
    };
  }

  normalize(raw: RawAnswer) {
    return normalizeClaudeResponse(raw.payload);
  }
}
