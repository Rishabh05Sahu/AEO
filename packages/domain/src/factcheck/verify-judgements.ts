import { segmentAnswer, type ClaimJudgement, type ClaimVerdict } from "@acknowleg/answer-engines";
import { numbersIn } from "../competitors/battlecards/verify-battlecard";
import { parsePrice } from "../competitors/pricing/parse-price";
import { isAttributedSegment, type NamedTarget } from "../visibility/sentiment/evidence-text";

const MIN_WORDS = 4;
const MAX_EVIDENCE = 3;
/** Claim types whose correctness is a number: a contradiction must show a different one. */
const NUMERIC_TYPES = new Set(["pricing", "performance"]);

export interface ClaimRef {
  type: string;
  text: string;
}

export interface VerifiedFinding {
  claimId: string;
  verdict: ClaimVerdict;
  /** The cited answer segments, joined: always the answer's own words. */
  excerpt: string;
}

/** free / paid / custom, or null when the text states no price. */
const priceKind = (text: string) => {
  const kind = parsePrice(text).kind;
  return kind === "unknown" ? null : kind;
};

const words = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/**
 * Keeps judgements whose cited segments exist, are about the brand (they name it, or sit in its
 * section of a list) and, for numbers, actually disagree (contradicts) or agree (supports) with the
 * claim. Duplicates are removed. Nothing is rewritten.
 */
export function verifyJudgements(
  answerText: string,
  brand: { names: string[]; competitorNames: string[][] },
  claims: ReadonlyMap<string, ClaimRef>,
  judgements: ClaimJudgement[],
): { findings: VerifiedFinding[]; dropped: number } {
  const segments = segmentAnswer(answerText);
  const named: NamedTarget[] = [
    { ref: "brand", names: brand.names },
    ...brand.competitorNames.map((names, i) => ({ ref: `c${i}`, names })),
  ];
  const seen = new Set<string>();
  const findings: VerifiedFinding[] = [];
  let dropped = 0;

  for (const j of judgements) {
    const claim = claims.get(j.claimId);
    const cited = [...new Set(j.evidence)].filter((n) => n >= 1 && n <= segments.length).sort((a, b) => a - b);
    const excerpt = cited.map((n) => segments[n - 1]).join(" ");
    const key = `${j.claimId}|${j.verdict}|${excerpt}`;
    let valid =
      claim !== undefined &&
      cited.length > 0 &&
      cited.length <= MAX_EVIDENCE &&
      cited.length === new Set(j.evidence).size &&
      words(excerpt) >= MIN_WORDS &&
      !seen.has(key) &&
      isAttributedSegment(segments, cited[0]! - 1, excerpt, "brand", named);
    if (valid && claim) {
      const stated = numbersIn(excerpt);
      const truth = new Set(numbersIn(claim.text));
      if (j.verdict === "contradicts" && NUMERIC_TYPES.has(claim.type)) {
        // A different number, or a different kind of price ("Free tier" vs "from $99/month").
        const kindDiffers =
          claim.type === "pricing" && priceKind(excerpt) !== null && priceKind(excerpt) !== priceKind(claim.text);
        valid = stated.some((n) => !truth.has(n)) || kindDiffers;
      } else if (j.verdict === "supports" && stated.length > 0 && truth.size > 0) {
        valid = stated.some((n) => truth.has(n));
      }
    }
    if (!valid) {
      dropped += 1;
      continue;
    }
    seen.add(key);
    findings.push({ claimId: j.claimId, verdict: j.verdict, excerpt });
  }
  return { findings, dropped };
}
