import type { Logger } from "@acknowleg/core";
import { withScheduler } from "@acknowleg/db";
import { enqueueJob, NonRetryableJobError, registerJob, registerSystemJob, type JobQueue } from "@acknowleg/jobs";
import { runDetectors } from "./detect/run-detectors";
import { detectOpportunitiesJob } from "./opportunities.schema";
import { recordOpportunities } from "./record-opportunities";

/** Runs all detectors for one brand and records the result. */
export const detectOpportunitiesRegistration = registerJob(detectOpportunitiesJob, async (ctx) => {
  const detected = await runDetectors(ctx.organizationId, ctx.input.brandId);
  if (!detected) throw new NonRetryableJobError("Brand no longer exists");
  return recordOpportunities(ctx.organizationId, ctx.input.brandId, detected);
});

/**
 * Daily detection for every brand with active monitoring (scheduler context: ids only). The
 * idempotency key (brand + date) keeps a retried tick from queueing twice.
 */
export async function dispatchDailyDetection(queue: JobQueue, log: Logger, now = new Date()) {
  const brands = await withScheduler((tx) =>
    tx.monitoringSchedule.findMany({ where: { isEnabled: true }, select: { organizationId: true, brandId: true } }),
  );
  const day = now.toISOString().slice(0, 10);
  let queued = 0;
  for (const brand of brands) {
    const { deduplicated } = await enqueueJob(
      queue,
      detectOpportunitiesJob,
      { brandId: brand.brandId },
      { organizationId: brand.organizationId, idempotencyKey: `${brand.brandId}:daily:${day}` },
    );
    if (!deduplicated) queued += 1;
  }
  if (queued) log.info({ queued }, "daily opportunity detection queued");
  return { queued };
}

/** 06:00 UTC daily, after overnight monitoring runs. */
export function opportunityDispatcher(queue: JobQueue) {
  return registerSystemJob(
    { name: "opportunities.dispatch-daily", cron: "0 6 * * *", timeoutSeconds: 300 },
    async (log) => {
      await dispatchDailyDetection(queue, log);
    },
  );
}
