export interface FoundRow {
  key: string;
  name: string;
  excerpt: string;
  competes: boolean;
  snapshotId: string;
  engine: string;
}

export interface CompetitorSuggestionRow {
  key: string;
  name: string;
  excerpt: string;
  snapshotId: string;
  /** Measured: distinct answers naming it. */
  answers: number;
  engines: string[];
  /** Model-estimated: at least half of those answers present it as an alternative. */
  likelyCompetitor: boolean;
}

/** Groups found companies by key; likely competitors first, then by answers naming them (pure). */
export function rankSuggestions(
  rows: FoundRow[],
  excluded: ReadonlySet<string>,
  limit: number,
): CompetitorSuggestionRow[] {
  const groups = new Map<
    string,
    { first: FoundRow; answers: Set<string>; competing: Set<string>; engines: Set<string> }
  >();
  for (const row of rows) {
    if (excluded.has(row.key)) continue;
    const group = groups.get(row.key) ?? { first: row, answers: new Set(), competing: new Set(), engines: new Set() };
    group.answers.add(row.snapshotId);
    if (row.competes) group.competing.add(row.snapshotId);
    group.engines.add(row.engine);
    groups.set(row.key, group);
  }
  return [...groups.values()]
    .map((g) => ({
      key: g.first.key,
      name: g.first.name,
      excerpt: g.first.excerpt,
      snapshotId: g.first.snapshotId,
      answers: g.answers.size,
      engines: [...g.engines].sort(),
      likelyCompetitor: g.competing.size * 2 >= g.answers.size,
    }))
    .sort(
      (a, b) =>
        Number(b.likelyCompetitor) - Number(a.likelyCompetitor) ||
        b.answers - a.answers ||
        a.name.localeCompare(b.name),
    )
    .slice(0, limit);
}
