import {
  MAX_EVIDENCE_SEGMENTS,
  segmentAnswer,
  squashText,
  type EntitySentiment,
  type SentimentLabel,
} from "@acknowleg/answer-engines";
import { isAttributedSegment, wordCount, type NamedTarget } from "./evidence-text";

const MAX_DESCRIPTORS = 5;
const MAX_DESCRIPTOR_LENGTH = 80;
/** A bare name or heading is not evidence. */
const MIN_EXCERPT_WORDS = 5;
/** Single words ("cost", "scalability") say nothing about how the company is portrayed. */
const MIN_DESCRIPTOR_WORDS = 2;

export interface SentimentTarget {
  competitorId: string | null;
  name: string;
  aliases: string[];
}

export interface VerifiedSentiment {
  competitorId: string | null;
  entityKey: string;
  entityName: string;
  label: SentimentLabel;
  descriptors: string[];
  /** The cited answer segments, joined: always the answer's own text. */
  excerpt: string;
}

export interface VerificationResult {
  kept: VerifiedSentiment[];
  /** Results dropped for lack of usable evidence, or with an unknown or repeated reference. */
  dropped: number;
  /** Descriptor phrases dropped because they are not in the answer or are single words. */
  droppedDescriptors: number;
}

function verifyDescriptors(folded: string, raw: string[]) {
  const kept: string[] = [];
  let dropped = 0;
  for (const value of raw) {
    const phrase = squashText(value);
    const valid =
      phrase.length <= MAX_DESCRIPTOR_LENGTH &&
      wordCount(phrase) >= MIN_DESCRIPTOR_WORDS &&
      folded.includes(phrase.toLowerCase());
    if (!valid) dropped += 1;
    else if (!kept.some((d) => d.toLowerCase() === phrase.toLowerCase()) && kept.length < MAX_DESCRIPTORS) {
      kept.push(phrase);
    }
  }
  return { kept, dropped };
}

/**
 * Turns the model's cited segment numbers into evidence and keeps only labels it supports: the
 * cited segments must exist, total at least five words and be about the company (they name it,
 * or sit in its section of a list). Descriptors must appear in the answer (case aside).
 */
export function verifySentiment(
  answerText: string,
  targets: ReadonlyMap<string, SentimentTarget>,
  results: EntitySentiment[],
): VerificationResult {
  const segments = segmentAnswer(answerText);
  const folded = squashText(answerText).toLowerCase();
  const named: NamedTarget[] = [...targets].map(([ref, t]) => ({ ref, names: [t.name, ...t.aliases] }));
  const seen = new Set<string>();
  const kept: VerifiedSentiment[] = [];
  let dropped = 0;
  let droppedDescriptors = 0;

  for (const result of results) {
    const target = targets.get(result.ref);
    const cited = [...new Set(result.evidence)].filter((n) => n >= 1 && n <= segments.length).sort((a, b) => a - b);
    const excerpt = cited.map((n) => segments[n - 1]).join(" ");
    const valid =
      target !== undefined &&
      !seen.has(result.ref) &&
      cited.length > 0 &&
      cited.length <= MAX_EVIDENCE_SEGMENTS &&
      cited.length === new Set(result.evidence).size &&
      wordCount(excerpt) >= MIN_EXCERPT_WORDS &&
      isAttributedSegment(segments, cited[0]! - 1, excerpt, result.ref, named);
    if (!target || !valid) {
      dropped += 1;
      continue;
    }
    seen.add(result.ref);
    const descriptors = verifyDescriptors(folded, result.descriptors);
    droppedDescriptors += descriptors.dropped;
    kept.push({
      competitorId: target.competitorId,
      entityKey: target.competitorId ?? "brand",
      entityName: target.name,
      label: result.label,
      descriptors: descriptors.kept,
      excerpt,
    });
  }
  return { kept, dropped, droppedDescriptors };
}
