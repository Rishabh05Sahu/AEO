import { AnswerEngineError, getTextEmbedder } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { applyGrouping } from "./apply-grouping";
import { SIMILARITY_THRESHOLD } from "./cluster";
import { ensureEmbeddings } from "./prompt-embeddings";
import { clusterTopicsJob, MAX_GROUPED_PROMPTS, type ClusterTopicsOutput } from "./topics.schema";

/** Embeds new or edited prompts, then regroups the brand's prompts into topics. */
export const clusterTopicsRegistration = registerJob(clusterTopicsJob, async (ctx): Promise<ClusterTopicsOutput> => {
  const { organizationId, input } = ctx;
  const embedder = getTextEmbedder();
  if (!embedder) throw new NonRetryableJobError("No embedding model is configured to group prompts");

  const prompts = await withTenant(organizationId, (tx) =>
    tx.prompt.findMany({
      where: { organizationId, brandId: input.brandId },
      orderBy: { createdAt: "asc" },
      select: { id: true, text: true, embedding: { select: { model: true, textHash: true, vector: true } } },
    }),
  );
  const included = prompts.slice(0, MAX_GROUPED_PROMPTS);
  const { vectors, embedded } = await ensureEmbeddings(organizationId, ctx.jobRunId, embedder, included).catch(
    (error: unknown) => {
      if (error instanceof AnswerEngineError && !error.retryable) throw new NonRetryableJobError(error.message);
      throw error;
    },
  );

  const result = await withTenant(organizationId, (tx) =>
    applyGrouping(tx, organizationId, input.brandId, vectors, SIMILARITY_THRESHOLD),
  );
  const output = {
    engine: embedder.engine,
    model: embedder.model,
    dimensions: embedder.dimensions,
    threshold: SIMILARITY_THRESHOLD,
    prompts: included.length,
    embedded,
    topics: result.topics,
    ungrouped: result.ungrouped,
    skipped: prompts.length - included.length,
  };
  ctx.log.info(output, "prompt topics grouped");
  return output;
});
