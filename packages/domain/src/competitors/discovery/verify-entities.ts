import { segmentAnswer, type FoundEntity } from "@acknowleg/answer-engines";
import { namePattern } from "../../visibility/sentiment/evidence-text";

const MIN_NAME = 2;
const MAX_NAME = 60;

export interface VerifiedEntity {
  /** Normalized identity used to count answers and remember decisions. */
  key: string;
  /** The name as written in the answer. */
  name: string;
  /** The first cited segment naming it: the evidence. */
  excerpt: string;
  /** Model-estimated: presented as an alternative rather than a complementary tool. */
  competes: boolean;
}

/** "PostHog, Inc.", "posthog" and "PostHog (cloud)" are the same company for counting. */
export function entityKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\b(?:inc|llc|ltd|corp|gmbh)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Keeps names that appear (whole words, any case) in a segment the model cited, are not the brand
 * or a tracked competitor (by name, alias or domain label, also inside longer names such as
 * "Amplitude Analytics"), and are not repeated.
 */
export function verifyEntities(
  answerText: string,
  found: FoundEntity[],
  known: string[],
): { entities: VerifiedEntity[]; dropped: number } {
  const segments = segmentAnswer(answerText);
  const knownKeys = known.map(entityKey).filter(Boolean);
  const seen = new Set<string>();
  const entities: VerifiedEntity[] = [];
  let dropped = 0;

  for (const entity of found) {
    const name = entity.name.replace(/\s+/g, " ").trim();
    const key = entityKey(name);
    const pattern = name.length >= MIN_NAME ? namePattern([name]) : null;
    const excerpt = pattern
      ? entity.evidence.map((n) => segments[n - 1]).find((segment) => segment !== undefined && pattern.test(segment))
      : undefined;
    const isKnown = knownKeys.some((k) => key === k || ` ${key} `.includes(` ${k} `));
    if (!key || name.length > MAX_NAME || !excerpt || isKnown || seen.has(key)) {
      dropped += 1;
      continue;
    }
    seen.add(key);
    entities.push({ key, name, excerpt, competes: entity.competes });
  }
  return { entities, dropped };
}
