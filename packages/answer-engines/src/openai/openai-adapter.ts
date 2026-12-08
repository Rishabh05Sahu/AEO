import { AnswerEngineError } from "../errors";
import type { AnswerEngineAdapter, EngineCapabilities, PromptRunInput, RawAnswer } from "../types";
import { classifyOpenAiError } from "./classify-error";
import { normalizeOpenAiResponse } from "./normalize";
import { responsesApiSchema } from "./response-schema";

const responseMetaSchema = responsesApiSchema.pick({ id: true, model: true });

const RESPONSES_URL = "https://api.openai.com/v1/responses";
const REQUEST_TIMEOUT_MS = 120_000;

export interface OpenAiAdapterOptions {
  apiKey: string;
  model: string;
}

const CAPABILITIES: EngineCapabilities = {
  engine: "openai",
  label: "OpenAI (web search)",
  collectionMethod: "api_search_grounded",
  supportsCitations: true,
  supportsLocation: true,
  provenanceNote:
    "Collected through the OpenAI Responses API with web search. Results approximate, but are not identical to, answers in the ChatGPT app.",
};

/** OpenAI Responses API with the web_search tool (one search-grounded answer per prompt). */
export class OpenAiAdapter implements AnswerEngineAdapter {
  readonly capabilities = CAPABILITIES;

  constructor(private readonly options: OpenAiAdapterOptions) {}

  async runPrompt(input: PromptRunInput, signal?: AbortSignal): Promise<RawAnswer> {
    const body = {
      model: this.options.model,
      input: input.prompt,
      tools: [{ type: "web_search", user_location: { type: "approximate", country: input.country } }],
      tool_choice: "auto",
      include: ["web_search_call.action.sources"],
      // Do not retain monitoring requests on OpenAI's side beyond what is required.
      store: false,
    };

    let response: Response;
    try {
      response = await fetch(RESPONSES_URL, {
        method: "POST",
        headers: { authorization: `Bearer ${this.options.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new AnswerEngineError("unavailable", `OpenAI request failed: ${reason}`);
    }

    const payload = await response.text();
    if (!response.ok) throw classifyOpenAiError(response.status, payload);

    const meta = responseMetaSchema.safeParse(safeParse(payload));
    if (!meta.success) throw new AnswerEngineError("invalid_response", "Unexpected OpenAI response shape");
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
    return normalizeOpenAiResponse(raw.payload);
  }
}

function safeParse(payload: string): unknown {
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}
