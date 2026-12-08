import {
  buildComposeInstruction,
  buildPlanInstruction,
  COMPOSE_RESPONSE_SCHEMA,
  parseComposition,
  parsePlan,
  PLAN_RESPONSE_SCHEMA,
} from "../analyst/instruction";
import type { AnalystModel, ComposeRequest, PlanRequest } from "../analyst/types";
import type { RawAnswer } from "../types";
import { callGenerateContent } from "./generate-content";
import { normalizeGeminiResponse } from "./normalize";

/** The analyst with Gemini structured output (temperature 0): plan tools, then compose a cited answer. */
export class GeminiAnalyst implements AnalystModel {
  readonly engine = "gemini";
  readonly label = "Gemini";

  constructor(private readonly options: { apiKey: string; model: string }) {}

  private call(text: string, schema: object, signal?: AbortSignal): Promise<RawAnswer> {
    return callGenerateContent({
      ...this.options,
      body: {
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: schema,
          temperature: 0,
          thinkingConfig: { thinkingBudget: 0 },
        },
      },
      engine: this.engine,
      collectionMethod: "api_model",
      signal,
    });
  }

  plan(request: PlanRequest, signal?: AbortSignal) {
    return this.call(buildPlanInstruction(request), PLAN_RESPONSE_SCHEMA, signal);
  }

  parsePlan(raw: RawAnswer) {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      calls: parsePlan(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }

  compose(request: ComposeRequest, signal?: AbortSignal) {
    return this.call(buildComposeInstruction(request), COMPOSE_RESPONSE_SCHEMA, signal);
  }

  parseComposition(raw: RawAnswer) {
    const answer = normalizeGeminiResponse(raw.payload);
    return {
      ...parseComposition(answer.text),
      usage: { inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens },
    };
  }
}
