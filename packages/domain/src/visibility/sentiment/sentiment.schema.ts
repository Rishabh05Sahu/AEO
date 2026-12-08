import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

/** Answers analyzed per backfill run; bounds cost and run time. */
export const BACKFILL_BATCH = 25;
/** Candidates scanned per backfill: answers whose quotes all failed verification are skipped. */
export const BACKFILL_SCAN = 100;

/** Classifies sentiment for a brand's recent answers that were collected without it. */
export const sentimentBackfillJob = defineJob({
  name: "visibility.analyze-sentiment",
  input: z.object({ brandId: z.uuid() }),
  retryLimit: 1,
  retryDelaySeconds: 60,
  timeoutSeconds: 600,
  concurrency: 1,
});

export const sentimentBackfillOutputSchema = z.object({
  analyzed: z.number().int(),
  failed: z.number().int(),
  /** Answers left for a later run (batch limit, or the monthly call limit was reached). */
  remaining: z.number().int(),
  budgetExhausted: z.boolean(),
});

export type SentimentBackfillOutput = z.infer<typeof sentimentBackfillOutputSchema>;
