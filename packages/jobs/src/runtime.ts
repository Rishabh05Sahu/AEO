import { createLogger } from "@acknowleg/core";
import type { z } from "zod";
import { NonRetryableJobError, type JobRegistration } from "./definition";
import { findJobRun, serializeError, updateJobRun } from "./job-run.repository";
import type { DeliveryInfo, JobEnvelope } from "./queue";

const TERMINAL_STATUSES = new Set(["succeeded", "cancelled"]);
const MAX_PROGRESS = 100;

/**
 * Executes one delivery of a job: loads the tenant-owned run, tracks status/attempts/progress,
 * and decides between retry and final failure. Safe against redelivery of completed runs.
 */
export async function executeDelivery<Schema extends z.ZodType>(
  registration: JobRegistration<Schema>,
  envelope: JobEnvelope,
  delivery: DeliveryInfo,
): Promise<void> {
  const { definition, handler } = registration;
  const { organizationId, jobRunId } = envelope;
  const log = createLogger("job").child({ job: definition.name, jobRunId, organizationId });

  const run = await findJobRun(organizationId, jobRunId);
  if (!run || TERMINAL_STATUSES.has(run.status)) {
    log.warn({ status: run?.status ?? "missing" }, "skipping delivery for unavailable or completed run");
    return;
  }

  await updateJobRun(organizationId, jobRunId, {
    status: "running",
    attempts: { increment: 1 },
    startedAt: run.startedAt ?? new Date(),
    error: undefined,
  });

  try {
    const input = definition.input.parse(run.input);
    const output = await handler({
      organizationId,
      jobRunId,
      input,
      log,
      isFinalAttempt: delivery.retryCount >= delivery.retryLimit,
      setProgress: async (percent) => {
        const progress = Math.max(0, Math.min(MAX_PROGRESS, Math.round(percent)));
        await updateJobRun(organizationId, jobRunId, { progress });
      },
    });
    await updateJobRun(organizationId, jobRunId, {
      status: "succeeded",
      output,
      progress: MAX_PROGRESS,
      finishedAt: new Date(),
    });
    log.info("job succeeded");
  } catch (error) {
    const retryable = !(error instanceof NonRetryableJobError) && delivery.retryCount < delivery.retryLimit;
    await updateJobRun(organizationId, jobRunId, {
      status: retryable ? "queued" : "failed",
      error: serializeError(error),
      ...(retryable ? {} : { finishedAt: new Date() }),
    });
    log.warn({ err: error, retryable, retryCount: delivery.retryCount }, "job attempt failed");
    // Rethrowing lets the queue schedule the retry; a final failure is acknowledged.
    if (retryable) throw error;
  }
}
