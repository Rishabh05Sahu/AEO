import type { Logger } from "@acknowleg/core";
import type { Prisma } from "@acknowleg/db";
import type { z } from "zod";

/**
 * Declarative description of a background job (docs/architecture/queue-architecture.md).
 * Definitions are imported by producers (web) and consumers (workers); handlers only by workers.
 */
export interface JobDefinition<Schema extends z.ZodType = z.ZodType> {
  /** Queue name, `<module>.<action>`. */
  readonly name: string;
  readonly input: Schema;
  /** Automatic retries after the first attempt. Use 0 for non-idempotent side effects. */
  readonly retryLimit: number;
  /** Base delay; pg-boss applies exponential backoff with jitter. */
  readonly retryDelaySeconds: number;
  /** A run exceeding this is considered failed and may be retried. */
  readonly timeoutSeconds: number;
  /** Maximum concurrent executions per worker process. */
  readonly concurrency: number;
}

export interface JobContext<Input> {
  readonly organizationId: string;
  readonly jobRunId: string;
  readonly input: Input;
  readonly log: Logger;
  /** True when no automatic retry follows a failure of this attempt. */
  readonly isFinalAttempt: boolean;
  /** Persists 0–100 progress for the UI. */
  readonly setProgress: (percent: number) => Promise<void>;
}

export type JobHandler<Schema extends z.ZodType> = (
  ctx: JobContext<z.output<Schema>>,
) => Promise<Prisma.InputJsonValue>;

export interface JobRegistration<Schema extends z.ZodType = z.ZodType> {
  readonly definition: JobDefinition<Schema>;
  readonly handler: JobHandler<Schema>;
}

export function defineJob<Schema extends z.ZodType>(definition: JobDefinition<Schema>): JobDefinition<Schema> {
  return definition;
}

export function registerJob<Schema extends z.ZodType>(
  definition: JobDefinition<Schema>,
  handler: JobHandler<Schema>,
): JobRegistration<Schema> {
  return { definition, handler };
}

/** Throw from a handler when retrying cannot help (bad input, missing resource). */
export class NonRetryableJobError extends Error {
  override readonly name = "NonRetryableJobError";
}
