import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

export const FACTCHECK_WINDOW_DAYS = 30;
/** Answers checked per backfill run; bounds cost and run time. */
export const BACKFILL_BATCH = 25;
export const CLAIM_TYPES = [
  "pricing",
  "feature",
  "integration",
  "certification",
  "performance",
  "company",
  "comparison",
  "other",
] as const;

/** Checks recent answers that were collected before the claims existed (or whose check failed). */
export const checkAnswersJob = defineJob({
  name: "factcheck.check-answers",
  input: z.object({ brandId: z.uuid() }),
  retryLimit: 1,
  retryDelaySeconds: 60,
  timeoutSeconds: 600,
  concurrency: 1,
});

export const claimInputSchema = z.object({
  type: z.enum(CLAIM_TYPES),
  text: z.string().trim().min(5).max(500),
  sourceUrl: z
    .url({ protocol: /^https?$/ })
    .max(2000)
    .optional(),
  verifiedAt: z.iso.date().optional(),
});
