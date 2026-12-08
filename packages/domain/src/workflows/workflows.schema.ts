import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

/** Executes the run's next node and enqueues the one after (ADR 0026). */
export const advanceJob = defineJob({
  name: "workflows.advance",
  input: z.object({ runId: z.uuid() }),
  // Read-only steps may be retried; side-effecting steps never are (see advance.job.ts).
  retryLimit: 2,
  retryDelaySeconds: 30,
  timeoutSeconds: 300,
  concurrency: 4,
});

export const TERMINAL = new Set(["succeeded", "failed", "rejected", "cancelled", "limit_reached"]);

export const createWorkflowSchema = z.object({
  name: z.string().trim().min(3).max(120),
  template: z.string().optional(),
  definition: z.unknown().optional(),
});

export const scheduleSchema = z.object({ schedule: z.enum(["off", "daily", "weekly"]) });

export const approvalDecisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  comment: z.string().trim().max(1000).optional(),
});
