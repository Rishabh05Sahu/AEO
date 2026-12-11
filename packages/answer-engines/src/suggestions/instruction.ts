import { z } from "zod";
import { AnswerEngineError } from "../errors";
import { PROMPT_INTENTS, type ProposedPrompt, type SuggestionRequest } from "./types";

const MAX_LISTED_PROMPTS = 50;

const INTENT_GUIDE = [
  "category: looking for the best tools in the category",
  "problem: describing a problem without naming a product type",
  "use_case: a specific team, role, company size or workflow",
  "comparison: comparing two named competitors",
  "alternatives: looking for alternatives to a named competitor",
].join("\n- ");

/**
 * Builds the instruction for generating unbranded buyer questions. The brand name is excluded
 * on purpose: prompts that name the brand would inflate its measured visibility.
 */
export function buildSuggestionInstruction(request: SuggestionRequest): string {
  const competitors = request.competitors.length ? request.competitors.join(", ") : "none listed";
  const existing = request.existingPrompts.slice(0, MAX_LISTED_PROMPTS).map((p) => `- ${p}`);
  const lines = [
    `You help a B2B software company choose questions to monitor in AI assistants such as ChatGPT and Gemini.`,
    `Product category: ${request.category}`,
    `Known competitors: ${competitors}`,
    `Buyer market (ISO country): ${request.country}`,
    `Question language: ${request.language ?? "English"}`,
    ``,
    `Write ${request.count} distinct questions a potential buyer in that market would type into an AI assistant while researching this category.`,
    `Rules:`,
    `- Never mention "${request.brandName}" or its website.`,
    `- Write every question in ${request.language ?? "English"}, naturally, as a buyer in that market would ask, in one sentence of at most 25 words.`,
    `- Write the rationales in English.`,
    `- Mix these intents:\n- ${INTENT_GUIDE}`,
    request.competitors.length
      ? `- Comparison and alternatives questions may only name the known competitors.`
      : `- No competitors are known: do not write comparison or alternatives questions, and name no products.`,
    `- For each question give a one-sentence rationale explaining which buying moment it represents.`,
    `- Do not claim how often a question is asked.`,
  ];
  if (existing.length) lines.push(`Do not repeat or rephrase these existing questions:`, ...existing);
  return lines.join("\n");
}

const proposedSchema = z.object({
  prompts: z.array(
    z.object({
      text: z.string().trim().min(1),
      intent: z.enum(PROMPT_INTENTS),
      rationale: z.string().trim(),
    }),
  ),
});

/** Validates the model's JSON output. Malformed output is an invalid response, never guessed at. */
export function parseProposedPrompts(text: string): ProposedPrompt[] {
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Reported below.
  }
  const parsed = proposedSchema.safeParse(json);
  if (!parsed.success) throw new AnswerEngineError("invalid_response", "The model returned malformed suggestions");
  return parsed.data.prompts;
}

/** Gemini responseSchema (OpenAPI subset) matching proposedSchema. */
export const SUGGESTIONS_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    prompts: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          text: { type: "STRING" },
          intent: { type: "STRING", enum: [...PROMPT_INTENTS] },
          rationale: { type: "STRING" },
        },
        required: ["text", "intent", "rationale"],
        propertyOrdering: ["text", "intent", "rationale"],
      },
    },
  },
  required: ["prompts"],
} as const;
