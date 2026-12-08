import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

const RETRY_LIMIT = 2;
const RETRY_DELAY_SECONDS = 60;
const TIMEOUT_SECONDS = 180;
// Provider rate limits are per account; keep per-worker parallelism modest.
const CONCURRENCY = 3;

/** Runs one prompt against one answer engine and records the evidence. */
export const runPromptJob = defineJob({
  name: "visibility.run-prompt",
  input: z.object({ promptRunId: z.uuid() }),
  retryLimit: RETRY_LIMIT,
  retryDelaySeconds: RETRY_DELAY_SECONDS,
  timeoutSeconds: TIMEOUT_SECONDS,
  concurrency: CONCURRENCY,
});
