/** Per-prompt brand visibility (pure). Shows which buyer questions the brand wins or loses. */

export interface PromptSnapshotEvidence {
  promptId: string;
  /** Position of the monitored brand in this answer, or null when not mentioned. */
  brandPosition: number | null;
  /** Name of the tracked competitor mentioned first, if any. */
  leadingCompetitor: string | null;
}

export interface PromptVisibility {
  promptId: string;
  text: string;
  answers: number;
  brandMentionRate: number;
  brandAveragePosition: number | null;
  /** Competitor most often mentioned first when the brand is absent or ranked lower. */
  topCompetitor: string | null;
}

const round = (value: number) => Math.round(value * 1000) / 1000;

export function computePromptVisibility(
  snapshots: PromptSnapshotEvidence[],
  prompts: { id: string; text: string }[],
): PromptVisibility[] {
  return prompts
    .map((prompt) => {
      const answers = snapshots.filter((s) => s.promptId === prompt.id);
      const positions = answers.flatMap((s) => (s.brandPosition === null ? [] : [s.brandPosition]));
      return {
        promptId: prompt.id,
        text: prompt.text,
        answers: answers.length,
        brandMentionRate: answers.length ? round(positions.length / answers.length) : 0,
        brandAveragePosition: positions.length ? round(positions.reduce((a, b) => a + b, 0) / positions.length) : null,
        topCompetitor: mostFrequent(answers.flatMap((s) => (s.leadingCompetitor ? [s.leadingCompetitor] : []))),
      };
    })
    .filter((row) => row.answers > 0)
    .sort((a, b) => a.brandMentionRate - b.brandMentionRate || b.answers - a.answers);
}

function mostFrequent(values: string[]): string | null {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best: string | null = null;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount) [best, bestCount] = [value, count];
  }
  return best;
}
