import type { ProposedPrompt } from "@acknowleg/answer-engines";
import { extractMentions, type TrackedEntity } from "../../visibility/extraction";

const MIN_LENGTH = 5;
const MAX_LENGTH = 500;

export interface FilterResult {
  kept: ProposedPrompt[];
  skipped: { duplicate: number; branded: number; invalid: number };
}

/** Comparison key: case, spacing and trailing punctuation do not make a question new. */
export function promptKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\s?.!]+$/, "")
    .trim();
}

/**
 * Keeps suggestions that are new, valid and unbranded. Questions that name the brand are
 * dropped because they would inflate its measured visibility.
 */
export function filterSuggestions(
  proposed: ProposedPrompt[],
  options: { brand: TrackedEntity; knownTexts: string[]; limit: number },
): FilterResult {
  const seen = new Set(options.knownTexts.map(promptKey));
  const result: FilterResult = { kept: [], skipped: { duplicate: 0, branded: 0, invalid: 0 } };
  for (const prompt of proposed) {
    const text = prompt.text.replace(/\s+/g, " ").trim();
    if (text.length < MIN_LENGTH || text.length > MAX_LENGTH) {
      result.skipped.invalid += 1;
    } else if (extractMentions(text, [options.brand]).length > 0) {
      result.skipped.branded += 1;
    } else if (seen.has(promptKey(text))) {
      result.skipped.duplicate += 1;
    } else if (result.kept.length < options.limit) {
      seen.add(promptKey(text));
      result.kept.push({ ...prompt, text, rationale: prompt.rationale.trim() });
    }
  }
  return result;
}
