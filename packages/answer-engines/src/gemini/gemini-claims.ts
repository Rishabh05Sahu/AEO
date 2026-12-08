import { buildClaimInstruction, CLAIM_RESPONSE_SCHEMA, parseClaimCheck } from "../claims/instruction";
import type { ClaimChecker, ClaimCheckRequest, ParsedClaimCheck } from "../claims/types";
import type { RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

/** Claim checking with Gemini structured output (temperature 0); reads only the stored answer. */
export class GeminiClaimChecker implements ClaimChecker {
  readonly engine = "gemini";
  readonly label = "Gemini";

  constructor(private readonly options: { apiKey: string; model: string }) {}

  check(request: ClaimCheckRequest, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: {
        contents: [{ role: "user", parts: [{ text: buildClaimInstruction(request) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: CLAIM_RESPONSE_SCHEMA,
          temperature: 0,
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      engine: this.engine,
      collectionMethod: "api_model",
      signal,
    });
  }

  parse(raw: RawAnswer): ParsedClaimCheck {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      judgements: parseClaimCheck(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }
}
