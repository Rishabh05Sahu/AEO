import { SENTIMENT_LABELS, type SentimentLabel } from "@acknowleg/answer-engines";

export interface SentimentRow {
  snapshotId: string;
  entityKey: string;
  entityName: string;
  label: SentimentLabel;
  descriptors: string[];
  excerpt: string;
  engine: string;
  model: string;
  collectedAt: Date;
}

export interface EntitySentimentSummary {
  entityKey: string;
  entityName: string;
  isBrand: boolean;
  analyzed: number;
  counts: Record<SentimentLabel, number>;
  /** Share of analyzed answers that are positive, 0–1. */
  positiveRate: number;
}

export interface DescriptorCount {
  phrase: string;
  answers: number;
}

const TOP_DESCRIPTORS = 12;
const CONCERNS_LIMIT = 5;

const emptyCounts = () => Object.fromEntries(SENTIMENT_LABELS.map((l) => [l, 0])) as Record<SentimentLabel, number>;

/** Per-company label counts, the brand first, then by number of analyzed answers. */
export function summarizeByEntity(rows: SentimentRow[]): EntitySentimentSummary[] {
  const byKey = new Map<string, EntitySentimentSummary>();
  for (const row of rows) {
    const summary = byKey.get(row.entityKey) ?? {
      entityKey: row.entityKey,
      entityName: row.entityName,
      isBrand: row.entityKey === "brand",
      analyzed: 0,
      counts: emptyCounts(),
      positiveRate: 0,
    };
    summary.analyzed += 1;
    summary.counts[row.label] += 1;
    byKey.set(row.entityKey, summary);
  }
  return [...byKey.values()]
    .map((s) => ({ ...s, positiveRate: s.counts.positive / s.analyzed }))
    .sort((a, b) => Number(b.isBrand) - Number(a.isBrand) || b.analyzed - a.analyzed);
}

/** Phrases used about the brand, counted once per answer, most frequent first. */
export function topDescriptors(rows: SentimentRow[]): DescriptorCount[] {
  const counts = new Map<string, DescriptorCount>();
  for (const row of rows) {
    if (row.entityKey !== "brand") continue;
    for (const phrase of new Set(row.descriptors.map((d) => d.toLowerCase()))) {
      const entry = counts.get(phrase) ?? { phrase, answers: 0 };
      entry.answers += 1;
      counts.set(phrase, entry);
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.answers - a.answers || a.phrase.localeCompare(b.phrase))
    .slice(0, TOP_DESCRIPTORS);
}

/** Newest negative or mixed brand portrayals, with their evidence. */
export function brandConcerns(rows: SentimentRow[]): SentimentRow[] {
  return rows
    .filter((row) => row.entityKey === "brand" && (row.label === "negative" || row.label === "mixed"))
    .sort((a, b) => b.collectedAt.getTime() - a.collectedAt.getTime())
    .slice(0, CONCERNS_LIMIT);
}
