import { z } from "zod";
import { AnswerEngineError } from "../errors";
import { segmentAnswer } from "./segments";
import { SENTIMENT_LABELS, type EntitySentiment, type SentimentRequest } from "./types";

const MAX_DESCRIPTORS = 5;
export const MAX_EVIDENCE_SEGMENTS = 3;

/**
 * Builds the instruction for judging how one answer portrays each listed company. The answer is
 * shown as numbered segments and the model cites segment numbers, so evidence cannot be invented.
 */
export function buildSentimentInstruction(request: SentimentRequest): string {
  const entities = request.entities.map((e) =>
    e.aliases.length ? `- ${e.ref}: ${e.name} (also called ${e.aliases.join(", ")})` : `- ${e.ref}: ${e.name}`,
  );
  const segments = segmentAnswer(request.answerText).map((segment, index) => `[${index + 1}] ${segment}`);
  return [
    `You analyse how an AI assistant's answer portrays companies. Judge only what the answer says; ignore your own knowledge.`,
    `Companies (reference: name):`,
    ...entities,
    ``,
    `For each company, return:`,
    `- ref: its reference.`,
    `- label: "positive" (recommended, praised), "negative" (criticised, warned against), "mixed" (clear praise and criticism) or "neutral" (only listed or described factually).`,
    `- evidence: the numbers of 1 to ${MAX_EVIDENCE_SEGMENTS} segments that best show how the answer portrays this company. Use segments about this company (its own section if the answer is a list), not headings or introductions.`,
    `- descriptors: up to ${MAX_DESCRIPTORS} phrases of 2-6 words the answer uses about this company, copied exactly from the answer. Empty if there are none.`,
    ``,
    `Answer, split into numbered segments:`,
    ...segments,
  ].join("\n");
}

const sentimentSchema = z.object({
  results: z.array(
    z.object({
      ref: z.string().trim().min(1),
      label: z.enum(SENTIMENT_LABELS),
      evidence: z.array(z.number().int()).max(20),
      descriptors: z.array(z.string().trim()).max(20),
    }),
  ),
});

/** Validates the model's JSON output. Malformed output is an invalid response, never guessed at. */
export function parseSentimentResults(text: string): EntitySentiment[] {
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Reported below.
  }
  const parsed = sentimentSchema.safeParse(json);
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "The model returned malformed sentiment");
  return parsed.data.results;
}

/** Gemini responseSchema (OpenAPI subset) matching sentimentSchema. */
export const SENTIMENT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    results: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          ref: { type: "STRING" },
          label: { type: "STRING", enum: [...SENTIMENT_LABELS] },
          evidence: { type: "ARRAY", items: { type: "INTEGER" } },
          descriptors: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["ref", "label", "evidence", "descriptors"],
        propertyOrdering: ["ref", "label", "evidence", "descriptors"],
      },
    },
  },
  required: ["results"],
} as const;
