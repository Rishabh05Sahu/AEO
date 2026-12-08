import { clusterPrompts } from "../../prompts/topics/cluster";

/** Calibrated live on PostHog and Amplitude features with gemini-embedding-001 (ADR 0019). */
export const FEATURE_SIMILARITY_THRESHOLD = 0.88;

export interface FeatureItem {
  competitorId: string;
  pageId: string;
  /** As written on the page. */
  name: string;
  key: string;
  line: number;
}

export interface ComputedGroup {
  /** The shortest member name, verbatim (ties: code-point order). */
  name: string;
  competitors: number;
  members: FeatureItem[];
}

/**
 * Groups features by meaning (deterministic average linkage on unit vectors). Every feature
 * belongs to exactly one group; features similar to nothing form groups of one. Groups shared
 * by most competitors come first.
 */
export function groupFeatures(
  items: FeatureItem[],
  vectors: ReadonlyMap<string, number[]>,
  threshold = FEATURE_SIMILARITY_THRESHOLD,
): ComputedGroup[] {
  const embedded = items.flatMap((item, index) => {
    const vector = vectors.get(item.key);
    return vector ? [{ id: String(index).padStart(6, "0"), vector }] : [];
  });
  const result = clusterPrompts(embedded, [], threshold);
  const clusters = [...result.groups, ...result.ungrouped.map((id) => [id])];
  return clusters
    .map((ids) => {
      const members = ids.map((id) => items[Number(id)]!);
      // Code-point order (not locale order) keeps names identical on every machine.
      const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
      const name = [...members].sort((a, b) => a.name.length - b.name.length || byCodePoint(a.name, b.name))[0]!.name;
      return { name, competitors: new Set(members.map((m) => m.competitorId)).size, members };
    })
    .sort(
      (a, b) => b.competitors - a.competitors || b.members.length - a.members.length || a.name.localeCompare(b.name),
    );
}
