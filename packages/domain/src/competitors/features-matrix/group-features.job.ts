import { randomUUID } from "node:crypto";
import { AnswerEngineError, getTextEmbedder } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { defineJob, NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { z } from "zod";
import { collectFeatures, featureVectors } from "./collect-features";
import { FEATURE_SIMILARITY_THRESHOLD, groupFeatures } from "./group-features";

/** Groups competitors' features by meaning into one comparison (recomputed in full each run). */
export const groupFeaturesJob = defineJob({
  name: "competitors.group-features",
  input: z.object({ brandId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 30,
  timeoutSeconds: 300,
  concurrency: 1,
});

export const groupFeaturesOutputSchema = z.object({
  model: z.string(),
  threshold: z.number(),
  features: z.number().int(),
  embedded: z.number().int(),
  groups: z.number().int(),
  shared: z.number().int(),
});

export const groupFeaturesRegistration = registerJob(groupFeaturesJob, async (ctx) => {
  const embedder = getTextEmbedder();
  if (!embedder) throw new NonRetryableJobError("No embedding model is configured to compare features");
  const { organizationId, input } = ctx;
  const items = await collectFeatures(organizationId, input.brandId);
  const { vectors, embedded } = await featureVectors(organizationId, ctx.jobRunId, embedder, items).catch(
    (error: unknown) => {
      if (error instanceof AnswerEngineError && !error.retryable) throw new NonRetryableJobError(error.message);
      throw error;
    },
  );
  const groups = groupFeatures(items, vectors);

  await withTenant(organizationId, async (tx) => {
    await tx.featureGroup.deleteMany({ where: { organizationId, brandId: input.brandId } });
    // Two bulk inserts regardless of size: one query per group timed out on real data (100+ groups).
    const rows = groups.map((group) => ({ id: randomUUID(), group }));
    await tx.featureGroup.createMany({
      data: rows.map(({ id, group }) => ({
        id,
        organizationId,
        brandId: input.brandId,
        name: group.name,
        competitors: group.competitors,
      })),
    });
    await tx.featureGroupMember.createMany({
      data: rows.flatMap(({ id, group }) => group.members.map((m) => ({ ...m, organizationId, groupId: id }))),
    });
  });
  const output = {
    model: embedder.model,
    threshold: FEATURE_SIMILARITY_THRESHOLD,
    features: items.length,
    embedded,
    groups: groups.length,
    shared: groups.filter((g) => g.competitors >= 2).length,
  };
  ctx.log.info(output, "competitor features grouped");
  return output;
});
