import {
  buildSuggestionInstruction,
  parseProposedPrompts,
  SUGGESTIONS_RESPONSE_SCHEMA,
} from "../suggestions/instruction";
import type { ParsedSuggestions, PromptSuggester, SuggestionRequest } from "../suggestions/types";
import type { RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

export interface GeminiSuggesterOptions {
  apiKey: string;
  model: string;
}

/**
 * Prompt suggestions from Gemini with structured JSON output. No Google Search grounding
 * (ADR 0012): suggestions come from model knowledge and are reviewed by a person.
 */
export class GeminiSuggester implements PromptSuggester {
  readonly engine = "gemini";
  readonly label = "Gemini";

  constructor(private readonly options: GeminiSuggesterOptions) {}

  suggest(request: SuggestionRequest, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: {
        contents: [{ role: "user", parts: [{ text: buildSuggestionInstruction(request) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: SUGGESTIONS_RESPONSE_SCHEMA,
          // A short structured list needs no extended reasoning; keeps cost and latency low.
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      engine: this.engine,
      collectionMethod: "api_model",
      signal,
    });
  }

  parse(raw: RawAnswer): ParsedSuggestions {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      prompts: parseProposedPrompts(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }
}
