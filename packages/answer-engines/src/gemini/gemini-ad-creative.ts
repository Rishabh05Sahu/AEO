import { AD_CREATIVE_RESPONSE_SCHEMA, buildAdCreativeInstruction, parseAdCreative } from "../ad-creative/instruction";
import type { AdCreativeRequest, AdCreativeWriter, ParsedAdCreative } from "../ad-creative/types";
import type { RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

/** Ad copy drafts with Gemini structured output. A little temperature gives distinct variants. */
export class GeminiAdCreativeWriter implements AdCreativeWriter {
  readonly engine = "gemini";
  readonly label = "Gemini";

  constructor(private readonly options: { apiKey: string; model: string }) {}

  write(request: AdCreativeRequest, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: {
        contents: [{ role: "user", parts: [{ text: buildAdCreativeInstruction(request) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: AD_CREATIVE_RESPONSE_SCHEMA,
          temperature: 0.7,
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      engine: this.engine,
      collectionMethod: "api_model",
      signal,
    });
  }

  parse(raw: RawAnswer): ParsedAdCreative {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      variants: parseAdCreative(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }
}
