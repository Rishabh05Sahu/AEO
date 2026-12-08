import { keywords, tokens } from "../../website/gaps/keywords";

const MAX_NAME_WORDS = 3;
const MAX_FALLBACK_LENGTH = 60;

/**
 * Names a group after the distinctive words most of its prompts share, in order of how many
 * prompts use them, e.g. "Retention, cohort". Explainable and deterministic; people can rename.
 * Company names are excluded so topics describe the question, not a vendor.
 */
export function nameTopic(texts: string[], companyNames: string[]): string {
  const counts = new Map<string, { prompts: number; first: number }>();
  // Keywords are stems ("analysi"); show each as the word it first came from ("analysis").
  const surface = new Map<string, string>();
  let order = 0;
  for (const text of texts) {
    for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
      const stem = tokens(word)[0];
      if (stem && !surface.has(stem)) surface.set(stem, word);
    }
    for (const word of keywords(text, companyNames)) {
      // `first` is the word's first appearance across all prompts, to keep natural word order.
      const entry = counts.get(word) ?? { prompts: 0, first: order++ };
      entry.prompts += 1;
      counts.set(word, entry);
    }
  }
  const shared = [...counts]
    .filter(([, entry]) => entry.prompts >= Math.max(2, Math.ceil(texts.length / 2)))
    .sort((a, b) => b[1].prompts - a[1].prompts || a[1].first - b[1].first || a[0].localeCompare(b[0]))
    .slice(0, MAX_NAME_WORDS)
    .map(([stem]) => surface.get(stem) ?? stem);
  if (shared.length === 0) {
    const first = [...texts].sort()[0] ?? "Topic";
    return first.length > MAX_FALLBACK_LENGTH ? `${first.slice(0, MAX_FALLBACK_LENGTH - 1)}…` : first;
  }
  const name = shared.join(", ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Jaccard overlap of two member sets. */
export function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let shared = 0;
  for (const id of a) if (b.has(id)) shared += 1;
  const union = a.size + b.size - shared;
  return union === 0 ? 0 : shared / union;
}

/** Minimum Jaccard overlap for a new group to keep an existing topic's identity (and name). */
export const IDENTITY_OVERLAP = 0.5;

/**
 * Matches new groups to existing topics so ids and renamed names survive regrouping. Greedy by
 * highest overlap; each topic is used at most once. Returns group index → existing topic id.
 */
export function matchExistingTopics(
  groups: string[][],
  existing: { id: string; members: string[] }[],
): Map<number, string> {
  const pairs: { group: number; topicId: string; value: number }[] = [];
  groups.forEach((group, index) => {
    const members = new Set(group);
    for (const topic of existing) {
      const value = overlap(members, new Set(topic.members));
      if (value >= IDENTITY_OVERLAP) pairs.push({ group: index, topicId: topic.id, value });
    }
  });
  pairs.sort((a, b) => b.value - a.value || a.group - b.group || a.topicId.localeCompare(b.topicId));
  const matched = new Map<number, string>();
  const used = new Set<string>();
  for (const pair of pairs) {
    if (matched.has(pair.group) || used.has(pair.topicId)) continue;
    matched.set(pair.group, pair.topicId);
    used.add(pair.topicId);
  }
  return matched;
}
