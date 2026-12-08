import { clampScore, type Candidate } from "./types";

/** Content gaps as computed for the Website tab (find-content-gaps.ts). Low-priority gaps are not opportunities. */
export function fromContentGaps(
  brandId: string,
  gaps: { key: string; kind: string; priority: string; title: string; reason: string; suggestion: string }[],
  promptIdOf: (gapKey: string) => string | null,
): Candidate[] {
  return gaps
    .filter((gap) => gap.priority !== "low")
    .map((gap) => {
      const promptId = promptIdOf(gap.key);
      return {
        type: gap.kind === "competitor_page_missing" ? ("missing_comparison" as const) : ("content_gap" as const),
        key: gap.key,
        title: gap.title,
        reason: gap.reason,
        suggestion: gap.suggestion,
        score: gap.priority === "high" ? 70 : 50,
        evidence: [{ label: "Content gaps", link: `brands/${brandId}/website` }],
        metric: promptId ? { kind: "prompt_mention_rate" as const, promptId } : { kind: "brand_mention_rate" as const },
      };
    });
}

const ISSUE_SCORE: Record<string, number> = { high: 80, medium: 60, low: 40 };

/** AGT-08: open FactCheck issues (AI contradicting the brand's claims). Score from the issue's severity. */
export function fromFactIssues(
  brandId: string,
  issues: {
    id: string;
    severity: string;
    excerpt: string;
    occurrences: number;
    lastSnapshotId: string;
    claim: { text: string; type: string };
  }[],
): Candidate[] {
  return issues.map((issue) => ({
    type: "fact_issue",
    key: `issue:${issue.id}`,
    title: `AI states something that contradicts your ${issue.claim.type} claim`,
    reason: `“${issue.excerpt.slice(0, 200)}” (in ${issue.occurrences} answer${issue.occurrences === 1 ? "" : "s"}) contradicts “${issue.claim.text}”.`,
    suggestion: "Make the correct fact easy to find: update your page and the third-party sources these answers cite.",
    score: ISSUE_SCORE[issue.severity] ?? 40,
    evidence: [
      { label: "FactCheck issue", link: `brands/${brandId}/facts` },
      { label: "Latest answer", link: `brands/${brandId}/answers/${issue.lastSnapshotId}` },
    ],
    metric: null,
  }));
}

/** Claims verified more than this long ago may be out of date (AGT-08). */
export const STALE_CLAIM_DAYS = 180;

export function fromStaleClaims(
  brandId: string,
  claims: { id: string; text: string; verifiedAt: Date | null }[],
  now: Date,
): Candidate[] {
  const cutoff = now.getTime() - STALE_CLAIM_DAYS * 86_400_000;
  return claims
    .filter((claim) => claim.verifiedAt && claim.verifiedAt.getTime() < cutoff)
    .map((claim) => ({
      type: "stale_claim",
      key: `claim:${claim.id}`,
      title: "Re-verify an old claim",
      reason: `“${claim.text.slice(0, 200)}” was last verified on ${claim.verifiedAt!.toISOString().slice(0, 10)}, more than ${STALE_CLAIM_DAYS} days ago.`,
      suggestion: "Confirm the claim is still true and update its verification date, or retire it.",
      score: 35,
      evidence: [{ label: "Claims", link: `brands/${brandId}/facts` }],
      metric: null,
    }));
}

const BLOCKED_SCORE: Record<string, number> = { search_engine: 90, search: 75, user_request: 65 };

/**
 * AGT-12: robots.txt blocks a crawler that fetches pages for answers or search. Training crawlers
 * are left alone: blocking them is a legitimate choice.
 */
export function fromCrawlerAccess(
  brandId: string,
  crawlers: { token: string; operator: string; purpose: string; allowed: boolean; rule: string | null }[],
): Candidate[] {
  return crawlers
    .filter((c) => !c.allowed && BLOCKED_SCORE[c.purpose] !== undefined)
    .map((c) => ({
      type: "crawler_blocked",
      key: `crawler:${c.token}`,
      title: `robots.txt blocks ${c.token} (${c.operator})`,
      reason: `${c.token} fetches pages for ${c.purpose.replace("_", " ")} answers and is disallowed${c.rule ? ` by “${c.rule}”` : ""}.`,
      suggestion: `Allow ${c.token} in robots.txt if you want ${c.operator}'s answers to read your pages.`,
      score: clampScore(BLOCKED_SCORE[c.purpose]!),
      evidence: [{ label: "AI crawler access", link: `brands/${brandId}/website` }],
      metric: null,
    }));
}
