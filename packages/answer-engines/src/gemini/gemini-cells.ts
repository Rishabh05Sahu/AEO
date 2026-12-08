import {
  buildCellInstruction,
  CELL_RESPONSE_SCHEMA,
  parseCell,
  type CellRequest,
  type CellWriter,
} from "../cells/cells";
import type { RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

/** One sheet cell with Gemini structured output. */
export class GeminiCellWriter implements CellWriter {
  readonly engine = "gemini";
  readonly label = "Gemini";

  constructor(private readonly options: { apiKey: string; model: string }) {}

  write(request: CellRequest, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: {
        contents: [{ role: "user", parts: [{ text: buildCellInstruction(request) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: CELL_RESPONSE_SCHEMA,
          temperature: 0.2,
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      engine: this.engine,
      collectionMethod: "api_model",
      signal,
    });
  }

  parse(raw: RawAnswer) {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      value: parseCell(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }
}
