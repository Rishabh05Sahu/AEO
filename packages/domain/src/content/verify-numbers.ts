import { segmentAnswer } from "@acknowleg/answer-engines";
import { numbersIn } from "../competitors/battlecards/verify-battlecard";
import { plainText } from "./markdown";

export interface ContentFlag {
  /** The draft's own sentence. */
  excerpt: string;
  /** Numbers in it that no evidence item contains. */
  numbers: string[];
}

const MAX_FLAGS = 50;

/**
 * CNT-33: sentences stating numbers (prices, percentages, counts, years) that appear in none of
 * the evidence the draft was written from. Applied to generated and edited text alike; a flag
 * means "check this", not "this is wrong".
 */
export function unsupportedNumbers(body: string, evidenceTexts: string[], title = ""): ContentFlag[] {
  const known = new Set([...evidenceTexts, title].flatMap(numbersIn));
  const flags: ContentFlag[] = [];
  const seen = new Set<string>();
  for (const line of body.split("\n")) {
    // List markers and heading levels are formatting, not facts.
    // ("## 1. Pricing" carries no fact either.)
    const text = plainText(line.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|>\s?)?(?:\d{1,3}[.)]\s+)?/, ""));
    for (const sentence of segmentAnswer(text)) {
      const numbers = [...new Set(numbersIn(sentence))].filter((n) => !known.has(n));
      if (numbers.length === 0 || seen.has(sentence)) continue;
      seen.add(sentence);
      flags.push({ excerpt: sentence, numbers });
      if (flags.length >= MAX_FLAGS) return flags;
    }
  }
  return flags;
}
