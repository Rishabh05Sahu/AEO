import { buildPricingInstruction, parsePricingPlans, PRICING_RESPONSE_SCHEMA } from "../pricing/instruction";
import type { ParsedPricing, PricingExtractor, PricingRequest } from "../pricing/types";
import type { RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

export interface GeminiPricingOptions {
  apiKey: string;
  model: string;
}

/** Plan extraction with Gemini structured output (temperature 0). Reads only the stored page text. */
export class GeminiPricingExtractor implements PricingExtractor {
  readonly engine = "gemini";
  readonly label = "Gemini";

  constructor(private readonly options: GeminiPricingOptions) {}

  extract(request: PricingRequest, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: {
        contents: [{ role: "user", parts: [{ text: buildPricingInstruction(request) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: PRICING_RESPONSE_SCHEMA,
          temperature: 0,
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      engine: this.engine,
      collectionMethod: "api_model",
      signal,
    });
  }

  parse(raw: RawAnswer): ParsedPricing {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      plans: parsePricingPlans(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }
}
