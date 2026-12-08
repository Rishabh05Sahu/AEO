import { createLogger } from "@acknowleg/core";
import { JOB_REGISTRATIONS, setWorkerQueue, systemJobs } from "@acknowleg/domain/jobs";
import { executeDelivery, PgBossQueue, type JobRegistration } from "@acknowleg/jobs";

const log = createLogger("workers");
const ALL_QUEUES = "*";

/** WORKER_QUEUES lets one image run as several services, each consuming a subset of queues. */
function selectRegistrations(): JobRegistration[] {
  const wanted = (process.env.WORKER_QUEUES ?? ALL_QUEUES).split(",").map((name) => name.trim());
  if (wanted.includes(ALL_QUEUES)) return [...JOB_REGISTRATIONS];
  const known = new Set(JOB_REGISTRATIONS.map((registration) => registration.definition.name));
  const unknown = wanted.filter((name) => !known.has(name));
  if (unknown.length > 0) throw new Error(`Unknown queues in WORKER_QUEUES: ${unknown.join(", ")}`);
  return JOB_REGISTRATIONS.filter((registration) => wanted.includes(registration.definition.name));
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_APP_URL;
  if (!connectionString) throw new Error("DATABASE_APP_URL is not configured");

  const queue = new PgBossQueue({ connectionString, role: "consumer" });
  await queue.start();
  // Job handlers enqueue follow-up jobs (e.g. the next workflow step) through this queue.
  setWorkerQueue(queue);
  const registrations = selectRegistrations();
  for (const registration of registrations) {
    await queue.work(registration.definition, (envelope, delivery) =>
      executeDelivery(registration, envelope, delivery),
    );
  }
  // pg-boss creates one job per cron tick cluster-wide, so every worker may host system jobs.
  const scheduled = process.env.WORKER_SYSTEM_JOBS === "off" ? [] : systemJobs(queue);
  for (const systemJob of scheduled) await queue.runSystemJob(systemJob);
  log.info(
    { queues: registrations.map((r) => r.definition.name), systemJobs: scheduled.map((j) => j.definition.name) },
    "workers started",
  );

  const shutdown = async (signal: string) => {
    log.info({ signal }, "shutting down; waiting for active jobs");
    await queue.stop();
    process.exit(0);
  };
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  log.fatal({ err: error }, "workers failed to start");
  process.exit(1);
});
