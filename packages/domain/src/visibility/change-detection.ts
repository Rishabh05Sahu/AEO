/**
 * Structured comparison of two answers to the same prompt from the same engine (pure).
 * Wording is ignored on purpose: model answers are always phrased differently. Only changes
 * a user can act on and verify in the evidence are reported.
 */

export interface AnswerEvidence {
  /** Position of the monitored brand, or null when absent. */
  brandPosition: number | null;
  /** Tracked competitors mentioned, by id. */
  competitorIds: string[];
  /** Cited or consulted source domains. */
  domains: string[];
}

export type ChangeKind = "brand_lost" | "brand_gained" | "position_changed" | "competitors_changed" | "sources_changed";

export interface AnswerDiff {
  kind: ChangeKind;
  brandPositionBefore: number | null;
  brandPositionAfter: number | null;
  competitorsAdded: string[];
  competitorsRemoved: string[];
  domainsAdded: string[];
  domainsRemoved: string[];
}

const without = (values: string[], remove: string[]) => {
  const removeSet = new Set(remove);
  return [...new Set(values)].filter((value) => !removeSet.has(value)).sort();
};

function kindOf(diff: Omit<AnswerDiff, "kind">): ChangeKind | null {
  const { brandPositionBefore: before, brandPositionAfter: after } = diff;
  if (before !== null && after === null) return "brand_lost";
  if (before === null && after !== null) return "brand_gained";
  if (before !== after) return "position_changed";
  if (diff.competitorsAdded.length || diff.competitorsRemoved.length) return "competitors_changed";
  if (diff.domainsAdded.length || diff.domainsRemoved.length) return "sources_changed";
  return null;
}

/** Returns null when nothing material changed. Competitor ids are mapped to names for display. */
export function diffAnswers(
  previous: AnswerEvidence,
  current: AnswerEvidence,
  competitorNames: ReadonlyMap<string, string>,
): AnswerDiff | null {
  const name = (id: string) => competitorNames.get(id) ?? id;
  const base = {
    brandPositionBefore: previous.brandPosition,
    brandPositionAfter: current.brandPosition,
    competitorsAdded: without(current.competitorIds, previous.competitorIds).map(name),
    competitorsRemoved: without(previous.competitorIds, current.competitorIds).map(name),
    domainsAdded: without(current.domains, previous.domains),
    domainsRemoved: without(previous.domains, current.domains),
  };
  const kind = kindOf(base);
  return kind ? { kind, ...base } : null;
}
