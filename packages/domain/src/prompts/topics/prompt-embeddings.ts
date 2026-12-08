import { createHash } from "node:crypto";
import type { TextEmbedder } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { recordUsage } from "../../usage";
import { EMBEDDING_TEXTS } from "./topics.schema";

export interface PromptText {
  id: string;
  text: string;
  embedding: { model: string; textHash: string; vector: number[] } | null;
}

const textHash = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * Returns a vector per prompt, embedding only prompts whose cached vector is missing, stale
 * (text changed) or from a different model. New vectors are cached and the texts metered.
 */
export async function ensureEmbeddings(
  organizationId: string,
  jobRunId: string,
  embedder: TextEmbedder,
  prompts: PromptText[],
): Promise<{ vectors: Map<string, number[]>; embedded: number }> {
  const vectors = new Map<string, number[]>();
  const missing: PromptText[] = [];
  for (const prompt of prompts) {
    const cached = prompt.embedding;
    if (cached && cached.model === embedder.model && cached.textHash === textHash(prompt.text)) {
      vectors.set(prompt.id, cached.vector);
    } else {
      missing.push(prompt);
    }
  }
  if (missing.length === 0) return { vectors, embedded: 0 };

  const computed = await embedder.embed(missing.map((p) => p.text));
  await withTenant(organizationId, async (tx) => {
    for (const [index, prompt] of missing.entries()) {
      const data = {
        model: embedder.model,
        dimensions: embedder.dimensions,
        textHash: textHash(prompt.text),
        vector: computed[index]!,
      };
      await tx.promptEmbedding.upsert({
        where: { promptId: prompt.id },
        create: { ...data, promptId: prompt.id, organizationId },
        update: data,
      });
      vectors.set(prompt.id, computed[index]!);
    }
    await recordUsage(tx, organizationId, {
      meter: EMBEDDING_TEXTS,
      quantity: missing.length,
      provider: embedder.engine,
      model: embedder.model,
      jobRunId,
    });
  });
  return { vectors, embedded: missing.length };
}
