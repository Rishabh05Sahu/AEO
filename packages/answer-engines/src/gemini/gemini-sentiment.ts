import { buildSentimentInstruction, parseSentimentResults, SENTIMENT_RESPONSE_SCHEMA } from "../sentiment/instruction";
import type { ParsedSentiment, SentimentAnalyzer, SentimentRequest } from "../sentiment/types";
import type { RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

export interface GeminiSentimentOptions {
  apiKey: string;
  model: string;
}

/** Sentiment classification with Gemini structured output. Reads only the stored answer text. */
export class GeminiSentimentAnalyzer implements SentimentAnalyzer {
  readonly engine = "gemini";
  readonly label = "Gemini";

  constructor(private readonly options: GeminiSentimentOptions) {}

  analyze(request: SentimentRequest, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: {
        contents: [{ role: "user", parts: [{ text: buildSentimentInstruction(request) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: SENTIMENT_RESPONSE_SCHEMA,
          // Deterministic-leaning classification; no extended reasoning needed.
          temperature: 0,
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      engine: this.engine,
      collectionMethod: "api_model",
      signal,
    });
  }

  parse(raw: RawAnswer): ParsedSentiment {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      results: parseSentimentResults(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }
}
