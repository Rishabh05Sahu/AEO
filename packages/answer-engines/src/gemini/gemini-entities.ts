import { buildEntityInstruction, ENTITY_RESPONSE_SCHEMA, parseEntities } from "../entities/instruction";
import type { EntityExtractor, EntityRequest, ParsedEntities } from "../entities/types";
import type { RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

/** Company and product extraction with Gemini structured output; reads only the stored answer. */
export class GeminiEntityExtractor implements EntityExtractor {
  readonly engine = "gemini";
  readonly label = "Gemini";

  constructor(private readonly options: { apiKey: string; model: string }) {}

  extract(request: EntityRequest, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: {
        contents: [{ role: "user", parts: [{ text: buildEntityInstruction(request) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: ENTITY_RESPONSE_SCHEMA,
          temperature: 0,
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      engine: this.engine,
      collectionMethod: "api_model",
      signal,
    });
  }

  parse(raw: RawAnswer): ParsedEntities {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      entities: parseEntities(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }
}
