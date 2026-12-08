import type { AnswerEngineAdapter, EngineCapabilities, PromptRunInput, RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

export interface GeminiAdapterOptions {
  apiKey: string;
  model: string;
}

const CAPABILITIES: EngineCapabilities = {
  engine: "gemini",
  label: "Gemini (model knowledge)",
  collectionMethod: "api_model",
  supportsCitations: false,
  supportsLocation: false,
  provenanceNote:
    "Collected through the Gemini API without Google Search grounding: shows what the model recommends from its training data. It is not the Gemini app's live web answer and includes no citations.",
};

/**
 * Gemini generateContent WITHOUT Google Search grounding. Google's terms prohibit storing and
 * analyzing Grounded Results, so grounding is deliberately never enabled here (ADR 0012).
 */
export class GeminiAdapter implements AnswerEngineAdapter {
  readonly capabilities = CAPABILITIES;

  constructor(private readonly options: GeminiAdapterOptions) {}

  runPrompt(input: PromptRunInput, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: { contents: [{ role: "user", parts: [{ text: input.prompt }] }] },
      engine: CAPABILITIES.engine,
      collectionMethod: CAPABILITIES.collectionMethod,
      signal,
    });
  }

  normalize(raw: RawAnswer) {
    return normalizeGeminiResponse(raw.payload);
  }
}
