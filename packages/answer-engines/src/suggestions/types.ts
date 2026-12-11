import type { RawAnswer } from "../types";

/**
 * Buyer-intent categories for suggested prompts. They describe the kind of question, not its
 * popularity: suggestions are model output, never search-volume or demand data.
 */
export const PROMPT_INTENTS = ["category", "problem", "use_case", "comparison", "alternatives"] as const;
export type PromptIntent = (typeof PROMPT_INTENTS)[number];

export interface SuggestionRequest {
  brandName: string;
  /** What the brand sells, in the customer's words, e.g. "product analytics for B2B SaaS". */
  category: string;
  competitors: string[];
  /** Prompts already tracked or reviewed; the model is asked not to repeat them. */
  existingPrompts: string[];
  /** ISO 3166-1 alpha-2 market the buyer is in. */
  country: string;
  /** Language to write the questions in, by name (e.g. "Hindi"); English when absent. */
  language?: string;
  count: number;
}

export interface ProposedPrompt {
  text: string;
  intent: PromptIntent;
  rationale: string;
}

export interface ParsedSuggestions {
  prompts: ProposedPrompt[];
  usage: { inputTokens: number | null; outputTokens: number | null };
}

/** Generates candidate monitoring prompts. The raw provider response is kept like an answer. */
export interface PromptSuggester {
  readonly engine: string;
  readonly label: string;
  suggest(request: SuggestionRequest, signal?: AbortSignal): Promise<RawAnswer>;
  parse(raw: RawAnswer): ParsedSuggestions;
}
