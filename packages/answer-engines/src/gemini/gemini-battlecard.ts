import { BATTLECARD_RESPONSE_SCHEMA, buildBattlecardInstruction, parseBattlecard } from "../battlecards/instruction";
import type { BattlecardRequest, BattlecardWriter, ParsedBattlecard } from "../battlecards/types";
import type { RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

/** Battlecard bullets with Gemini structured output (temperature 0), from the evidence pack only. */
export class GeminiBattlecardWriter implements BattlecardWriter {
  readonly engine = "gemini";
  readonly label = "Gemini";

  constructor(private readonly options: { apiKey: string; model: string }) {}

  write(request: BattlecardRequest, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: {
        contents: [{ role: "user", parts: [{ text: buildBattlecardInstruction(request) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: BATTLECARD_RESPONSE_SCHEMA,
          temperature: 0,
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      engine: this.engine,
      collectionMethod: "api_model",
      signal,
    });
  }

  parse(raw: RawAnswer): ParsedBattlecard {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      bullets: parseBattlecard(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }
}
