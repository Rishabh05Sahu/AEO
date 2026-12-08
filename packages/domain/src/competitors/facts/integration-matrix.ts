export interface MatrixInput {
  competitorId: string;
  competitorName: string;
  extraction: { status: string; facts: { kind: string; name: string; key: string; line: number }[] } | null;
}

export interface IntegrationMatrix {
  competitors: { id: string; name: string }[];
  /** One row per integration; `present` maps competitor id → the page's own name for it. */
  rows: { key: string; name: string; present: Record<string, string> }[];
}

/**
 * Which competitor lists which integration, by literal normalized name (pure). Only competitors
 * with an extracted page are columns, so "not listed" never means "not checked".
 */
export function buildIntegrationMatrix(pages: MatrixInput[]): IntegrationMatrix {
  const competitors = new Map<string, string>();
  const rows = new Map<string, { key: string; name: string; present: Record<string, string> }>();
  for (const page of pages) {
    if (page.extraction?.status !== "extracted") continue;
    competitors.set(page.competitorId, page.competitorName);
    for (const fact of page.extraction.facts) {
      if (fact.kind !== "integration") continue;
      const row = rows.get(fact.key) ?? { key: fact.key, name: fact.name, present: {} };
      row.present[page.competitorId] = fact.name;
      rows.set(fact.key, row);
    }
  }
  return {
    competitors: [...competitors].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    rows: [...rows.values()].sort(
      (a, b) => Object.keys(b.present).length - Object.keys(a.present).length || a.name.localeCompare(b.name),
    ),
  };
}
