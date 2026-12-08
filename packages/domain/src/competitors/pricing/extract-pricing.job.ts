import { getPricingExtractor } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { defineJob, NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { z } from "zod";
import { extractSnapshotPricing } from "./extract-pricing";

/** Extracts (or retries) pricing for a watched page's latest snapshot. */
export const extractPricingJob = defineJob({
  name: "competitors.extract-pricing",
  input: z.object({ pageId: z.uuid() }),
  retryLimit: 1,
  retryDelaySeconds: 60,
  timeoutSeconds: 180,
  concurrency: 2,
});

export const extractPricingRegistration = registerJob(extractPricingJob, async (ctx) => {
  const extractor = getPricingExtractor();
  if (!extractor) throw new NonRetryableJobError("No AI model is configured to read pricing");
  const latest = await withTenant(ctx.organizationId, (tx) =>
    tx.competitorPageSnapshot.findFirst({
      where: { organizationId: ctx.organizationId, pageId: ctx.input.pageId },
      orderBy: { fetchedAt: "desc" },
      select: { id: true },
    }),
  );
  if (!latest) throw new NonRetryableJobError("This page has no snapshot yet");
  const outcome = await extractSnapshotPricing(ctx.organizationId, latest.id, ctx.jobRunId, extractor);
  if (outcome.status === "budget_exhausted") throw new NonRetryableJobError("Monthly answer-engine call limit reached");
  return { snapshotId: latest.id, ...outcome };
});
