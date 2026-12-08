/** Average cosine similarity two prompts or groups need to be grouped (gemini-embedding-001; see ADR 0014). */
export const SIMILARITY_THRESHOLD = 0.87;

export interface EmbeddedPrompt {
  id: string;
  /** Unit-length vector. */
  vector: number[];
}

export interface Anchor {
  topicId: string;
  /** Unit-length vectors of the prompts a person put in this topic. */
  vectors: number[][];
}

export interface ClusterResult {
  /** promptId → topic id of the anchor it joined. */
  anchored: Map<string, string>;
  /** New groups of two or more prompt ids, each sorted; ordered by their first id. */
  groups: string[][];
  /** Prompts similar to nothing else. */
  ungrouped: string[];
}

export const dot = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);

/** Mean of each anchor's vectors; similarity to it is the average similarity to its members. */
function anchorSimilarity(vector: number[], anchor: Anchor): number {
  return anchor.vectors.reduce((sum, member) => sum + dot(vector, member), 0) / anchor.vectors.length;
}

/**
 * Deterministic grouping: no randomness, input sorted by id, ties broken by position.
 * 1. Each prompt joins the most similar anchor (a topic a person curated) when the average
 *    similarity to its pinned members reaches the threshold.
 * 2. The rest are grouped by average-linkage agglomeration: repeatedly merge the two groups
 *    with the highest average pairwise similarity, while it reaches the threshold.
 */
export function clusterPrompts(
  prompts: EmbeddedPrompt[],
  anchors: Anchor[],
  threshold = SIMILARITY_THRESHOLD,
): ClusterResult {
  const sorted = [...prompts].sort((a, b) => a.id.localeCompare(b.id));
  const anchored = new Map<string, string>();
  const free: EmbeddedPrompt[] = [];
  for (const prompt of sorted) {
    let best: { topicId: string; similarity: number } | null = null;
    for (const anchor of anchors) {
      const similarity = anchorSimilarity(prompt.vector, anchor);
      if (similarity >= threshold && (!best || similarity > best.similarity))
        best = { topicId: anchor.topicId, similarity };
    }
    if (best) anchored.set(prompt.id, best.topicId);
    else free.push(prompt);
  }

  const similarity = free.map((a) => free.map((b) => dot(a.vector, b.vector)));
  let groups = free.map((_, index) => [index]);
  const average = (a: number[], b: number[]) =>
    a.reduce((sum, i) => sum + b.reduce((inner, j) => inner + similarity[i]![j]!, 0), 0) / (a.length * b.length);

  for (;;) {
    let best: { i: number; j: number; value: number } | null = null;
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const value = average(groups[i]!, groups[j]!);
        if (value >= threshold && (!best || value > best.value)) best = { i, j, value };
      }
    }
    if (!best) break;
    const merged = [...groups[best.i]!, ...groups[best.j]!].sort((a, b) => a - b);
    groups = groups.filter((_, index) => index !== best.i && index !== best.j);
    groups.push(merged);
    groups.sort((a, b) => a[0]! - b[0]!);
  }

  const ids = (group: number[]) => group.map((index) => free[index]!.id);
  return {
    anchored,
    groups: groups.filter((g) => g.length >= 2).map(ids),
    ungrouped: groups.filter((g) => g.length === 1).flatMap(ids),
  };
}
