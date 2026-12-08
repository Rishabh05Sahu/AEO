import { computeVisibility, type SnapshotEvidence } from "./metrics";

/** Per-engine brand visibility (pure). Collection method travels with every row (ADR 0009). */
export interface EngineVisibility {
  engine: string;
  collectionMethod: string;
  answers: number;
  brandMentionRate: number;
  brandShareOfVoice: number;
  brandAveragePosition: number | null;
}

export interface EngineSnapshotEvidence extends SnapshotEvidence {
  engine: string;
  collectionMethod: string;
}

export function computeEngineVisibility(snapshots: EngineSnapshotEvidence[], brandName: string): EngineVisibility[] {
  const groups = new Map<string, EngineSnapshotEvidence[]>();
  for (const snapshot of snapshots) {
    const key = `${snapshot.engine}\u0000${snapshot.collectionMethod}`;
    groups.set(key, [...(groups.get(key) ?? []), snapshot]);
  }
  return [...groups.values()]
    .map((group) => {
      const [first] = group;
      const brand = computeVisibility(group, [{ competitorId: null, name: brandName }]).entities[0];
      return {
        engine: first?.engine ?? "",
        collectionMethod: first?.collectionMethod ?? "",
        answers: group.length,
        brandMentionRate: brand?.mentionRate ?? 0,
        brandShareOfVoice: brand?.shareOfVoice ?? 0,
        brandAveragePosition: brand?.averagePosition ?? null,
      };
    })
    .sort((a, b) => b.answers - a.answers);
}
