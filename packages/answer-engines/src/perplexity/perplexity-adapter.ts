import { z } from "zod";
import { AnswerEngineError, type AnswerEngineErrorKind } from "../errors";
import type {
  AnswerEngineAdapter,
  EngineCapabilities,
  NormalizedAnswer,
  NormalizedCitation,
  PromptRunInput,
  RawAnswer,
} from "../types";

/**
 * Perplexity Sonar API (chat completions with built-in web search). Perplexity publishes no
 * official TypeScript SDK for it, so this is a plain HTTPS call.
 */
const CHAT_URL = "https://api.perplexity.ai/chat/completions";
const REQUEST_TIMEOUT_MS = 120_000;

export interface PerplexityAdapterOptions {
  apiKey: string;
  model: string;
  /** Test hook: the HTTP client to use. */
  fetch?: typeof fetch;
}

const CAPABILITIES: EngineCapabilities = {
  engine: "perplexity",
  label: "Perplexity (Sonar, web search)",
  collectionMethod: "api_search_grounded",
  supportsCitations: true,
  supportsLocation: true,
  provenanceNote:
    "Collected through the Perplexity Sonar API, which searches the web for each answer. Results approximate, but are not identical to, answers in the Perplexity app.",
};

const responseSchema = z.object({
  id: z.string(),
  model: z.string(),
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
  citations: z.array(z.string()).nullable().optional(),
  search_results: z
    .array(z.object({ url: z.string(), title: z.string().nullable().optional() }))
    .nullable()
    .optional(),
  usage: z
    .object({ prompt_tokens: z.number().optional(), completion_tokens: z.number().optional() })
    .passthrough()
    .optional(),
});

function classify(status: number, body: string): AnswerEngineError {
  let message = `Perplexity request failed with HTTP ${status}`;
  try {
    const parsed = z.object({ error: z.object({ message: z.string() }) }).safeParse(JSON.parse(body));
    if (parsed.success) message = parsed.data.error.message;
  } catch {
    // Status-only classification.
  }
  const kind: AnswerEngineErrorKind =
    status === 401 || status === 403
      ? "auth"
      : status === 402 || /credit|quota|billing|insufficient/i.test(message)
        ? "quota"
        : status === 429
          ? "rate_limited"
          : status >= 500
            ? "unavailable"
            : "invalid_request";
  return new AnswerEngineError(kind, message, String(status));
}

function cleanUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    for (const key of [...url.searchParams.keys()]) if (key.startsWith("utm_")) url.searchParams.delete(key);
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Citations come as a numbered list the answer refers to as [1], [2]…: referenced ones are
 * inline, the rest (and other search results) were only consulted.
 */
export function normalizePerplexityResponse(payload: string): NormalizedAnswer {
  let json: unknown = null;
  try {
    json = JSON.parse(payload);
  } catch {
    // Reported below.
  }
  const parsed = responseSchema.safeParse(json);
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "Unexpected Perplexity response shape");
  const r = parsed.data;
  const text = r.choices[0]!.message.content.trim();
  const referenced = new Set([...text.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])));
  const titles = new Map((r.search_results ?? []).map((s) => [cleanUrl(s.url), s.title ?? null]));
  const citations = new Map<string, NormalizedCitation>();
  (r.citations ?? []).forEach((raw, i) => {
    const url = cleanUrl(raw);
    if (url && !citations.has(url))
      citations.set(url, { url, title: titles.get(url) ?? null, inline: referenced.has(i + 1) });
  });
  for (const s of r.search_results ?? []) {
    const url = cleanUrl(s.url);
    if (url && !citations.has(url)) citations.set(url, { url, title: s.title ?? null, inline: false });
  }
  return {
    text,
    citations: [...citations.values()],
    searchQueries: [],
    usage: {
      inputTokens: r.usage?.prompt_tokens ?? null,
      outputTokens: r.usage?.completion_tokens ?? null,
      toolCalls: 1,
    },
  };
}

export class PerplexityAdapter implements AnswerEngineAdapter {
  readonly capabilities = CAPABILITIES;

  constructor(private readonly options: PerplexityAdapterOptions) {}

  async runPrompt(input: PromptRunInput, signal?: AbortSignal): Promise<RawAnswer> {
    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(CHAT_URL, {
        method: "POST",
        headers: { authorization: `Bearer ${this.options.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: this.options.model,
          messages: [{ role: "user", content: input.prompt }],
          web_search_options: { user_location: { country: input.country } },
        }),
        signal: signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new AnswerEngineError("unavailable", `Perplexity request failed: ${(error as Error).message}`);
    }
    const payload = await response.text();
    if (!response.ok) throw classify(response.status, payload);
    let json: unknown = null;
    try {
      json = JSON.parse(payload);
    } catch {
      // Reported below.
    }
    const meta = responseSchema.pick({ id: true, model: true }).safeParse(json);
    if (!meta.success) throw new AnswerEngineError("invalid_response", "Unexpected Perplexity response shape");
    return {
      engine: CAPABILITIES.engine,
      model: meta.data.model,
      collectionMethod: CAPABILITIES.collectionMethod,
      providerResponseId: meta.data.id,
      collectedAt: new Date(),
      payload,
    };
  }

  normalize(raw: RawAnswer) {
    return normalizePerplexityResponse(raw.payload);
  }
}
