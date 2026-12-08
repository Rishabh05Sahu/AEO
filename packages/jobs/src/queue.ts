import type { JobDefinition } from "./definition";
import type { SystemJobRegistration } from "./system-job";

/** Minimal message carried by the queue. Inputs stay in job_runs (tenant-protected), not in the queue. */
export interface JobEnvelope {
  jobRunId: string;
  organizationId: string;
}

export interface DeliveryInfo {
  retryCount: number;
  retryLimit: number;
}

export type DeliveryHandler = (envelope: JobEnvelope, delivery: DeliveryInfo) => Promise<void>;

/**
 * Queue backend abstraction (ADR 0008). pg-boss today; SQS can implement the same contract.
 */
export interface JobQueue {
  start(): Promise<void>;
  stop(): Promise<void>;
  ensureQueue(definition: JobDefinition): Promise<void>;
  send(definition: JobDefinition, envelope: JobEnvelope): Promise<void>;
  work(definition: JobDefinition, handler: DeliveryHandler): Promise<void>;
  /** Schedules a recurring system job and consumes it (one execution per tick across workers). */
  runSystemJob(registration: SystemJobRegistration): Promise<void>;
}
