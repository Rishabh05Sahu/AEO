import { createLogger } from "@acknowleg/core";
import { PgBoss, type JobWithMetadata } from "pg-boss";
import type { JobDefinition } from "./definition";
import type { DeliveryHandler, JobEnvelope, JobQueue } from "./queue";
import type { SystemJobRegistration } from "./system-job";

const PG_BOSS_SCHEMA = "pgboss";
const log = createLogger("pg-boss");

export interface PgBossQueueOptions {
  connectionString: string;
  /** Producers (web) only send; consumers (workers) also run maintenance and scheduling. */
  role: "producer" | "consumer";
}

export class PgBossQueue implements JobQueue {
  private readonly boss: PgBoss;
  private started: Promise<unknown> | undefined;
  private readonly ensured = new Map<string, Promise<void>>();

  constructor(options: PgBossQueueOptions) {
    const isConsumer = options.role === "consumer";
    this.boss = new PgBoss({
      connectionString: options.connectionString,
      schema: PG_BOSS_SCHEMA,
      // The schema is created by a migration and owned by the runtime role (ADR 0008).
      createSchema: false,
      supervise: isConsumer,
      schedule: isConsumer,
    });
    this.boss.on("error", (error) => log.error({ err: error }, "pg-boss error"));
  }

  async start(): Promise<void> {
    this.started ??= this.boss.start();
    await this.started;
  }

  async stop(): Promise<void> {
    if (!this.started) return;
    await this.boss.stop({ graceful: true });
    this.started = undefined;
    this.ensured.clear();
  }

  /** Creates the queue once per process with the definition's retry and timeout policy. */
  ensureQueue(definition: JobDefinition): Promise<void> {
    let pending = this.ensured.get(definition.name);
    if (!pending) {
      pending = this.start().then(() =>
        this.boss.createQueue(definition.name, {
          retryLimit: definition.retryLimit,
          retryDelay: definition.retryDelaySeconds,
          retryBackoff: true,
          expireInSeconds: definition.timeoutSeconds,
        }),
      );
      this.ensured.set(definition.name, pending);
    }
    return pending;
  }

  async send(definition: JobDefinition, envelope: JobEnvelope): Promise<void> {
    await this.ensureQueue(definition);
    // singletonKey = jobRunId: the same run can never be queued twice.
    await this.boss.send(definition.name, { ...envelope }, { singletonKey: envelope.jobRunId });
  }

  async work(definition: JobDefinition, handler: DeliveryHandler): Promise<void> {
    await this.ensureQueue(definition);
    await this.boss.work(
      definition.name,
      { includeMetadata: true, batchSize: 1, localConcurrency: definition.concurrency },
      async ([job]: JobWithMetadata<JobEnvelope>[]) => {
        if (!job) return;
        await handler(job.data, { retryCount: job.retryCount, retryLimit: job.retryLimit });
      },
    );
  }

  async runSystemJob({ definition, handler }: SystemJobRegistration): Promise<void> {
    await this.start();
    // No retries: the next tick runs again anyway, and dispatchers must be idempotent.
    await this.boss.createQueue(definition.name, { retryLimit: 0, expireInSeconds: definition.timeoutSeconds });
    await this.boss.schedule(definition.name, definition.cron, null, { tz: "UTC" });
    const jobLog = log.child({ systemJob: definition.name });
    await this.boss.work(definition.name, { batchSize: 1, localConcurrency: 1 }, async () => {
      await handler(jobLog);
    });
  }
}
