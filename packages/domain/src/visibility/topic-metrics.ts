import type { PromptSnapshotEvidence } from "./prompt-metrics";

/** Brand visibility per prompt topic (pure): which themes of buyer questions the brand wins. */
export interface TopicVisibility {
  /** null = prompts not in any topic. */
  topicId: string | null;
  name: string;
  prompts: number;
  answers: number;
  brandMentionRate: number;
  brandAveragePosition: number | null;
  /** Competitor most often mentioned first in this topic's answers. */
  topCompetitor: string | null;
}

const round = (value: number) => Math.round(value * 1000) / 1000;

function mostFrequent(values: string[]): string | null {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

/**
 * Rolls answer evidence up to topics. Empty when no prompt has a topic, so brands that never
 * grouped their prompts see no topic table. Rows without answers are left out.
 */
export function computeTopicVisibility(
  snapshots: PromptSnapshotEvidence[],
  prompts: { id: string; topic: { id: string; name: string } | null }[],
): TopicVisibility[] {
  if (!prompts.some((p) => p.topic)) return [];
  const groups = new Map<string | null, { name: string; promptIds: Set<string> }>();
  for (const prompt of prompts) {
    const key = prompt.topic?.id ?? null;
    const group = groups.get(key) ?? { name: prompt.topic?.name ?? "Not in a topic", promptIds: new Set() };
    group.promptIds.add(prompt.id);
    groups.set(key, group);
  }
  return [...groups]
    .map(([topicId, group]) => {
      const answers = snapshots.filter((s) => group.promptIds.has(s.promptId));
      const positions = answers.flatMap((s) => (s.brandPosition === null ? [] : [s.brandPosition]));
      return {
        topicId,
        name: group.name,
        prompts: group.promptIds.size,
        answers: answers.length,
        brandMentionRate: answers.length ? round(positions.length / answers.length) : 0,
        brandAveragePosition: positions.length ? round(positions.reduce((a, b) => a + b, 0) / positions.length) : null,
        topCompetitor: mostFrequent(answers.flatMap((s) => (s.leadingCompetitor ? [s.leadingCompetitor] : []))),
      };
    })
    .filter((row) => row.answers > 0)
    .sort((a, b) => Number(a.topicId === null) - Number(b.topicId === null) || a.brandMentionRate - b.brandMentionRate);
}
