import { getFactExtractor } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { defineJob, NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { z } from "zod";
import { extractSnapshotFacts } from "./extract-facts";

/** Extracts (or retries) features and integrations for a watched page's latest snapshot. */
export const extractFactsJob = defineJob({
  name: "competitors.extract-facts",
  input: z.object({ pageId: z.uuid() }),
  retryLimit: 1,
  retryDelaySeconds: 60,
  timeoutSeconds: 180,
  concurrency: 2,
});

export const extractFactsRegistration = registerJob(extractFactsJob, async (ctx) => {
  const extractor = getFactExtractor();
  if (!extractor) throw new NonRetryableJobError("No AI model is configured to read features");
  const latest = await withTenant(ctx.organizationId, (tx) =>
    tx.competitorPageSnapshot.findFirst({
      where: { organizationId: ctx.organizationId, pageId: ctx.input.pageId },
      orderBy: { fetchedAt: "desc" },
      select: { id: true },
    }),
  );
  if (!latest) throw new NonRetryableJobError("This page has no snapshot yet");
  const outcome = await extractSnapshotFacts(ctx.organizationId, latest.id, ctx.jobRunId, extractor);
  if (outcome.status === "budget_exhausted") throw new NonRetryableJobError("Monthly answer-engine call limit reached");
  return { snapshotId: latest.id, ...outcome };
});
