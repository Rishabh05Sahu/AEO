/**
 * Visibility metrics computed from stored evidence (pure). Every number can be traced back to
 * the snapshots it was computed from. Definitions: docs/product/prd/module-a-visibility.md.
 */

export interface SnapshotEvidence {
  collectedAt: Date;
  mentions: { competitorId: string | null; position: number }[];
  citations: { domain: string; owner: "brand" | "competitor" | "other" }[];
}

export interface EntityRef {
  competitorId: string | null;
  name: string;
}

export interface EntityVisibility extends EntityRef {
  /** Answers mentioning the entity. */
  answersMentioned: number;
  /** answersMentioned / totalAnswers (0–1). */
  mentionRate: number;
  /** Entity's share of all tracked-entity mentions (0–1). */
  shareOfVoice: number;
  /** Mean 1-based position when mentioned; null when never mentioned. */
  averagePosition: number | null;
}

export interface DomainCitations {
  domain: string;
  owner: "brand" | "competitor" | "other";
  citations: number;
}

export interface VisibilityMetrics {
  totalAnswers: number;
  entities: EntityVisibility[];
  topDomains: DomainCitations[];
  daily: { date: string; answers: number; brandMentionRate: number }[];
}

const TOP_DOMAIN_LIMIT = 10;
const round = (value: number) => Math.round(value * 1000) / 1000;

export function computeVisibility(snapshots: SnapshotEvidence[], entities: EntityRef[]): VisibilityMetrics {
  const totalAnswers = snapshots.length;
  const totalMentions = snapshots.reduce((sum, s) => sum + s.mentions.length, 0);

  const entityStats = entities.map((entity) => {
    const positions = snapshots.flatMap((s) =>
      s.mentions.filter((m) => m.competitorId === entity.competitorId).map((m) => m.position),
    );
    return {
      ...entity,
      answersMentioned: positions.length,
      mentionRate: totalAnswers ? round(positions.length / totalAnswers) : 0,
      shareOfVoice: totalMentions ? round(positions.length / totalMentions) : 0,
      averagePosition: positions.length ? round(positions.reduce((a, b) => a + b, 0) / positions.length) : null,
    };
  });

  return { totalAnswers, entities: entityStats, topDomains: topDomains(snapshots), daily: dailyTrend(snapshots) };
}

function topDomains(snapshots: SnapshotEvidence[]): DomainCitations[] {
  const counts = new Map<string, DomainCitations>();
  for (const citation of snapshots.flatMap((s) => s.citations)) {
    const entry = counts.get(citation.domain) ?? { domain: citation.domain, owner: citation.owner, citations: 0 };
    entry.citations += 1;
    counts.set(citation.domain, entry);
  }
  return [...counts.values()].sort((a, b) => b.citations - a.citations).slice(0, TOP_DOMAIN_LIMIT);
}

function dailyTrend(snapshots: SnapshotEvidence[]) {
  const byDay = new Map<string, { answers: number; withBrand: number }>();
  for (const snapshot of snapshots) {
    const date = snapshot.collectedAt.toISOString().slice(0, 10);
    const day = byDay.get(date) ?? { answers: 0, withBrand: 0 };
    day.answers += 1;
    if (snapshot.mentions.some((m) => m.competitorId === null)) day.withBrand += 1;
    byDay.set(date, day);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, day]) => ({ date, answers: day.answers, brandMentionRate: round(day.withBrand / day.answers) }));
}
