import { computeVisibility, type EntityRef, type SnapshotEvidence } from "./metrics";

/**
 * A7: brand visibility per market (country × language), pure. A market exists once a prompt is
 * tracked in it; markets without answers in the window still appear with zero answers.
 */
export interface MarketVisibility {
  country: string;
  language: string;
  prompts: number;
  answers: number;
  brandMentionRate: number;
  brandShareOfVoice: number;
  brandAveragePosition: number | null;
  /** The competitor mentioned in most answers in this market, when any is. */
  leadingCompetitor: string | null;
}

export interface MarketSnapshotEvidence extends SnapshotEvidence {
  promptRun: { promptId: string };
}

export function computeMarketVisibility(
  snapshots: MarketSnapshotEvidence[],
  prompts: { id: string; country: string; language: string }[],
  entities: EntityRef[],
): MarketVisibility[] {
  const marketOf = new Map(prompts.map((p) => [p.id, `${p.country}\u0000${p.language}`]));
  const groups = new Map<string, { prompts: number; snapshots: MarketSnapshotEvidence[] }>();
  for (const prompt of prompts) {
    const key = `${prompt.country}\u0000${prompt.language}`;
    const group = groups.get(key) ?? { prompts: 0, snapshots: [] };
    group.prompts += 1;
    groups.set(key, group);
  }
  for (const snapshot of snapshots) {
    const key = marketOf.get(snapshot.promptRun.promptId);
    if (key) groups.get(key)?.snapshots.push(snapshot);
  }
  return [...groups.entries()]
    .map(([key, group]) => {
      const [country = "", language = ""] = key.split("\u0000");
      const metrics = computeVisibility(group.snapshots, entities);
      const brand = metrics.entities.find((e) => e.competitorId === null);
      const leader = metrics.entities
        .filter((e) => e.competitorId !== null && e.answersMentioned > 0)
        .sort((a, b) => b.answersMentioned - a.answersMentioned || a.name.localeCompare(b.name))[0];
      return {
        country,
        language,
        prompts: group.prompts,
        answers: group.snapshots.length,
        brandMentionRate: brand?.mentionRate ?? 0,
        brandShareOfVoice: brand?.shareOfVoice ?? 0,
        brandAveragePosition: brand?.averagePosition ?? null,
        leadingCompetitor: leader?.name ?? null,
      };
    })
    .sort(
      (a, b) => b.answers - a.answers || a.country.localeCompare(b.country) || a.language.localeCompare(b.language),
    );
}
