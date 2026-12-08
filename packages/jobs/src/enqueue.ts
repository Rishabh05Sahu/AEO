import { validationFailed } from "@acknowleg/core";
import { isUniqueViolation, withTenant, type JobRun, type Prisma } from "@acknowleg/db";
import type { z } from "zod";
import type { JobDefinition } from "./definition";
import { serializeError, updateJobRun } from "./job-run.repository";
import type { JobQueue } from "./queue";

export interface EnqueueOptions {
  organizationId: string;
  createdById?: string;
  /** Requests with the same key for the same job and organization return the existing run. */
  idempotencyKey: string;
}

/**
 * Records a job run and publishes it. Callers must already have authorized the request.
 * Returns the existing run when the idempotency key was used before (deduplication).
 */
export async function enqueueJob<Schema extends z.ZodType>(
  queue: JobQueue,
  definition: JobDefinition<Schema>,
  input: z.input<Schema>,
  options: EnqueueOptions,
): Promise<{ jobRun: JobRun; deduplicated: boolean }> {
  const parsed = definition.input.safeParse(input);
  if (!parsed.success) throw validationFailed(`Invalid input for ${definition.name}`);

  const created = await createRun(definition.name, parsed.data as Prisma.InputJsonValue, options);
  if (!created.inserted) return { jobRun: created.jobRun, deduplicated: true };

  try {
    await queue.send(definition, { jobRunId: created.jobRun.id, organizationId: options.organizationId });
  } catch (error) {
    await updateJobRun(options.organizationId, created.jobRun.id, {
      status: "failed",
      error: serializeError(error),
      finishedAt: new Date(),
    });
    throw error;
  }
  return { jobRun: created.jobRun, deduplicated: false };
}

async function createRun(jobName: string, input: Prisma.InputJsonValue, options: EnqueueOptions) {
  const { organizationId, idempotencyKey } = options;
  try {
    const jobRun = await withTenant(organizationId, (tx) =>
      tx.jobRun.create({
        data: { organizationId, jobName, idempotencyKey, input, createdById: options.createdById ?? null },
      }),
    );
    return { jobRun, inserted: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const jobRun = await withTenant(organizationId, (tx) =>
      tx.jobRun.findFirstOrThrow({ where: { organizationId, jobName, idempotencyKey } }),
    );
    return { jobRun, inserted: false };
  }
}
