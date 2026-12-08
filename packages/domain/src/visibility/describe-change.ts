import type { AnswerDiff } from "./change-detection";

export type ChangeTone = "negative" | "positive" | "neutral";

export interface ChangeDescription {
  headline: string;
  tone: ChangeTone;
  details: string[];
}

const list = (values: string[]) => values.join(", ");

/** Plain-language summary of a structured answer change, for the monitored brand. */
export function describeChange(change: AnswerDiff, brandName: string): ChangeDescription {
  const { brandPositionBefore: before, brandPositionAfter: after } = change;
  const details: string[] = [];
  if (change.competitorsAdded.length) details.push(`Competitors now mentioned: ${list(change.competitorsAdded)}`);
  if (change.competitorsRemoved.length) {
    details.push(`Competitors no longer mentioned: ${list(change.competitorsRemoved)}`);
  }
  if (change.domainsAdded.length) details.push(`New sources: ${list(change.domainsAdded)}`);
  if (change.domainsRemoved.length) details.push(`Sources dropped: ${list(change.domainsRemoved)}`);

  switch (change.kind) {
    case "brand_lost":
      return { headline: `${brandName} dropped out of the answer (was #${before})`, tone: "negative", details };
    case "brand_gained":
      return { headline: `${brandName} now appears in the answer at #${after}`, tone: "positive", details };
    case "position_changed": {
      const improved = after !== null && before !== null && after < before;
      return {
        headline: `${brandName} moved from #${before} to #${after}`,
        tone: improved ? "positive" : "negative",
        details,
      };
    }
    case "competitors_changed":
      return { headline: "Different competitors are mentioned", tone: "neutral", details };
    case "sources_changed":
      return { headline: "The answer relies on different sources", tone: "neutral", details };
  }
}
