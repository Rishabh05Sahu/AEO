import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

/** Embedding requests are metered separately from answer-engine calls (count = texts embedded). */
export const EMBEDDING_TEXTS = "embedding.texts";
/** Upper bound on prompts grouped per run; grouping is O(n³) in the worst case. */
export const MAX_GROUPED_PROMPTS = 500;

/** Groups a brand's prompts into topics by embedding similarity, keeping human edits. */
export const clusterTopicsJob = defineJob({
  name: "prompts.cluster-topics",
  input: z.object({ brandId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 30,
  timeoutSeconds: 300,
  concurrency: 2,
});

export const clusterTopicsOutputSchema = z.object({
  engine: z.string(),
  model: z.string(),
  dimensions: z.number().int(),
  threshold: z.number(),
  prompts: z.number().int(),
  /** Prompts whose embedding had to be computed (new, edited, or a different model). */
  embedded: z.number().int(),
  topics: z.number().int(),
  ungrouped: z.number().int(),
  /** Prompts not grouped because the run limit was reached. */
  skipped: z.number().int(),
});

export type ClusterTopicsOutput = z.infer<typeof clusterTopicsOutputSchema>;
