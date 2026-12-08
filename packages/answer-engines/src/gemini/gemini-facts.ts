import { buildFactInstruction, FACT_RESPONSE_SCHEMA, parseFacts } from "../facts/instruction";
import type { FactRequest, PageFactExtractor, ParsedFacts } from "../facts/types";
import type { RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

/** Feature and integration extraction with Gemini structured output; reads only the stored page text. */
export class GeminiFactExtractor implements PageFactExtractor {
  readonly engine = "gemini";
  readonly label = "Gemini";

  constructor(private readonly options: { apiKey: string; model: string }) {}

  extract(request: FactRequest, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: {
        contents: [{ role: "user", parts: [{ text: buildFactInstruction(request) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: FACT_RESPONSE_SCHEMA,
          temperature: 0,
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      engine: this.engine,
      collectionMethod: "api_model",
      signal,
    });
  }

  parse(raw: RawAnswer): ParsedFacts {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      facts: parseFacts(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }
}
