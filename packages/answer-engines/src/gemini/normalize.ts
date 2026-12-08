import { AnswerEngineError } from "../errors";
import type { NormalizedAnswer } from "../types";
import { generateContentSchema } from "./response-schema";

const COMPLETED = "STOP";

/**
 * Model-knowledge answers carry no citations: this adapter never enables Google Search
 * grounding (see ADR 0012). Thought-summary parts are excluded from the answer text.
 */
export function normalizeGeminiResponse(payload: string): NormalizedAnswer {
  let json: unknown = null;
  try {
    json = JSON.parse(payload);
  } catch {
    // Falls through to the schema error below.
  }
  const parsed = generateContentSchema.safeParse(json);
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "Unexpected Gemini response shape");

  const [candidate] = parsed.data.candidates;
  const text = (candidate?.content?.parts ?? [])
    .filter((part) => !part.thought && part.text)
    .map((part) => part.text)
    .join("")
    .trim();
  if (!text) {
    const reason = candidate?.finishReason ?? "no candidates";
    throw new AnswerEngineError("invalid_response", `Gemini returned no answer (${reason})`);
  }
  if (candidate?.finishReason && candidate.finishReason !== COMPLETED) {
    // Truncated or filtered answers are still evidence, but must not be mistaken for complete ones.
    return finish(`${text}\n\n[Answer ended early: ${candidate.finishReason}]`, parsed.data);
  }
  return finish(text, parsed.data);
}

function finish(text: string, data: ReturnType<typeof generateContentSchema.parse>): NormalizedAnswer {
  const usage = data.usageMetadata;
  return {
    text,
    citations: [],
    searchQueries: [],
    usage: {
      inputTokens: usage?.promptTokenCount ?? null,
      outputTokens: usage ? (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0) : null,
      toolCalls: 0,
    },
  };
}
