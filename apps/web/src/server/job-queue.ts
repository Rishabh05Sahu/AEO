import "server-only";
import { PgBossQueue, type JobQueue } from "@acknowleg/jobs";

let queue: JobQueue | undefined;

/** Producer-only queue: the web app publishes jobs; workers execute them (ADR 0001). */
export function getJobQueue(): JobQueue {
  if (queue) return queue;
  const connectionString = process.env.DATABASE_APP_URL;
  if (!connectionString) throw new Error("DATABASE_APP_URL is not configured");
  queue = new PgBossQueue({ connectionString, role: "producer" });
  return queue;
}
