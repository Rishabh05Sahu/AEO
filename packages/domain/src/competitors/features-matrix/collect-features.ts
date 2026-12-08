import type { TextEmbedder } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { recordUsage } from "../../usage";
import { EMBEDDING_TEXTS } from "../../prompts/topics/topics.schema";
import { FACT_PAGE_KINDS } from "../facts/extract-facts";
import type { FeatureItem } from "./group-features";

/**
 * Features from each competitor's latest successful extraction per watched features page,
 * one per competitor and key (the first page and line win).
 */
export async function collectFeatures(organizationId: string, brandId: string): Promise<FeatureItem[]> {
  const pages = await withTenant(organizationId, (tx) =>
    tx.competitorPage.findMany({
      where: { organizationId, brandId, kind: { in: [...FACT_PAGE_KINDS] } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        competitorId: true,
        factExtractions: {
          where: { status: "extracted" },
          orderBy: { snapshot: { fetchedAt: "desc" } },
          take: 1,
          select: { facts: { where: { kind: "feature" }, orderBy: { line: "asc" } } },
        },
      },
    }),
  );
  const seen = new Set<string>();
  const items: FeatureItem[] = [];
  for (const page of pages) {
    for (const fact of page.factExtractions[0]?.facts ?? []) {
      const id = `${page.competitorId}:${fact.key}`;
      if (seen.has(id)) continue;
      seen.add(id);
      items.push({ competitorId: page.competitorId, pageId: page.id, name: fact.name, key: fact.key, line: fact.line });
    }
  }
  return items;
}

/** Vectors per feature key; only keys not cached for this model are embedded (and metered). */
export async function featureVectors(
  organizationId: string,
  jobRunId: string,
  embedder: TextEmbedder,
  items: FeatureItem[],
): Promise<{ vectors: Map<string, number[]>; embedded: number }> {
  const names = new Map(items.map((item) => [item.key, item.name]));
  const cached = await withTenant(organizationId, (tx) =>
    tx.featureEmbedding.findMany({
      where: { organizationId, model: embedder.model, key: { in: [...names.keys()] } },
      select: { key: true, vector: true },
    }),
  );
  const vectors = new Map(cached.map((row) => [row.key, row.vector]));
  const missing = [...names].filter(([key]) => !vectors.has(key));
  if (missing.length === 0) return { vectors, embedded: 0 };

  const computed = await embedder.embed(missing.map(([, name]) => name));
  await withTenant(organizationId, async (tx) => {
    await tx.featureEmbedding.createMany({
      data: missing.map(([key], i) => ({ organizationId, model: embedder.model, key, vector: computed[i]! })),
      skipDuplicates: true,
    });
    await recordUsage(tx, organizationId, {
      meter: EMBEDDING_TEXTS,
      quantity: missing.length,
      provider: embedder.engine,
      model: embedder.model,
      jobRunId,
    });
  });
  missing.forEach(([key], i) => vectors.set(key, computed[i]!));
  return { vectors, embedded: missing.length };
}
