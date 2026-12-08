import type { JobQueue } from "@acknowleg/jobs";

let workerQueue: JobQueue | undefined;

/**
 * The queue job handlers use to enqueue follow-up jobs (e.g. the next workflow step). Set once by
 * the worker process at startup, and by tests.
 */
export function setWorkerQueue(queue: JobQueue | undefined): void {
  workerQueue = queue;
}

export function getWorkerQueue(): JobQueue {
  if (!workerQueue) throw new Error("The worker queue is not configured");
  return workerQueue;
}
