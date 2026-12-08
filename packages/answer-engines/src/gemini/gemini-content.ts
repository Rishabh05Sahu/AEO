import { buildContentInstruction, CONTENT_RESPONSE_SCHEMA, parseContent } from "../content/instruction";
import type { ContentRequest, ContentWriter, ParsedContent } from "../content/types";
import type { RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

/** Draft pages with Gemini structured output from the brief and evidence pack only. */
export class GeminiContentWriter implements ContentWriter {
  readonly engine = "gemini";
  readonly label = "Gemini";

  constructor(private readonly options: { apiKey: string; model: string }) {}

  write(request: ContentRequest, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: {
        contents: [{ role: "user", parts: [{ text: buildContentInstruction(request) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: CONTENT_RESPONSE_SCHEMA,
          // Some variety in wording is wanted; facts are constrained by the evidence and verified.
          temperature: 0.4,
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      engine: this.engine,
      collectionMethod: "api_model",
      signal,
    });
  }

  parse(raw: RawAnswer): ParsedContent {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      ...parseContent(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }
}
