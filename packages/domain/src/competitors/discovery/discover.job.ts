import { getEntityExtractor } from "@acknowleg/answer-engines";
import { defineJob, NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { z } from "zod";
import { brandContext, SCAN_BATCH, scanAnswer, unscannedSnapshots } from "./scan-answers";

/** Scans recent answers for companies that are not tracked yet. */
export const discoverCompetitorsJob = defineJob({
  name: "competitors.discover",
  input: z.object({ brandId: z.uuid() }),
  retryLimit: 1,
  retryDelaySeconds: 60,
  timeoutSeconds: 600,
  concurrency: 1,
});

export const discoverOutputSchema = z.object({
  scanned: z.number().int(),
  failed: z.number().int(),
  budgetExhausted: z.boolean(),
  /** Answers still waiting (batch limit or budget). */
  remaining: z.number().int(),
});

export const discoverCompetitorsRegistration = registerJob(discoverCompetitorsJob, async (ctx) => {
  const extractor = getEntityExtractor();
  if (!extractor) throw new NonRetryableJobError("No AI model is configured to find competitors");
  const { organizationId, input } = ctx;
  const context = await brandContext(organizationId, input.brandId);
  const batch = await unscannedSnapshots(organizationId, input.brandId, SCAN_BATCH);

  let scanned = 0;
  let failed = 0;
  let budgetExhausted = false;
  for (const [index, snapshot] of batch.entries()) {
    const outcome = await scanAnswer(organizationId, input.brandId, snapshot, context, extractor, ctx.jobRunId);
    if (outcome === "budget_exhausted") {
      budgetExhausted = true;
      break;
    }
    if (outcome === "scanned") scanned += 1;
    else failed += 1;
    await ctx.setProgress(Math.round(((index + 1) / batch.length) * 100));
  }
  const remaining = (await unscannedSnapshots(organizationId, input.brandId, 1000)).length;
  const output = { scanned, failed, budgetExhausted, remaining };
  ctx.log.info(output, "competitor discovery finished");
  return output;
});
