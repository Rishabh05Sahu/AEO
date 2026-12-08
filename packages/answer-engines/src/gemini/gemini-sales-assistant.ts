import {
  buildSalesAssistantInstruction,
  parseSalesAssistantReply,
  SALES_ASSISTANT_RESPONSE_SCHEMA,
} from "../sales-assistant/instruction";
import type { ParsedAssistantReply, SalesAssistant, SalesAssistantRequest } from "../sales-assistant/types";
import type { RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

/** Website assistant replies with Gemini structured output; low temperature keeps it factual. */
export class GeminiSalesAssistant implements SalesAssistant {
  readonly engine = "gemini";
  readonly label = "Gemini";

  constructor(private readonly options: { apiKey: string; model: string }) {}

  answer(request: SalesAssistantRequest, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: {
        contents: [{ role: "user", parts: [{ text: buildSalesAssistantInstruction(request) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: SALES_ASSISTANT_RESPONSE_SCHEMA,
          temperature: 0.2,
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      engine: this.engine,
      collectionMethod: "api_model",
      signal,
    });
  }

  parse(raw: RawAnswer): ParsedAssistantReply {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      ...parseSalesAssistantReply(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }
}
