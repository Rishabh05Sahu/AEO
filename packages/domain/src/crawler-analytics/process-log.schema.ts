import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

/** Turns an uploaded access log into AI crawler and AI referral aggregates, then deletes the file. */
export const processLogJob = defineJob({
  name: "website.process-log",
  input: z.object({ importId: z.uuid() }),
  retryLimit: 1,
  retryDelaySeconds: 30,
  timeoutSeconds: 600,
  concurrency: 1,
});
