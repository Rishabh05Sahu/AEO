import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";
import { METRIC_KINDS } from "./detect/types";

export const detectOpportunitiesJob = defineJob({
  name: "opportunities.detect",
  input: z.object({ brandId: z.uuid() }),
  retryLimit: 1,
  retryDelaySeconds: 60,
  timeoutSeconds: 300,
  concurrency: 2,
});

export const opportunityDecisionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("dismiss") }),
  z.object({ action: z.literal("reopen") }),
  z.object({ action: z.literal("snooze"), days: z.coerce.number().int().min(1).max(90) }),
]);

const optionalDate = z.iso
  .date()
  .optional()
  .or(z.literal("").transform(() => undefined));
const optionalUuid = z
  .uuid()
  .optional()
  .or(z.literal("").transform(() => undefined));

export const projectInputSchema = z.object({
  name: z.string().trim().min(3).max(150),
  objective: z.string().trim().max(1000).default(""),
  ownerId: optionalUuid,
  dueDate: optionalDate,
});

export const taskInputSchema = z.object({
  title: z.string().trim().min(2).max(300),
  assigneeId: optionalUuid,
  dueDate: optionalDate,
});

export const taskUpdateSchema = z.object({
  status: z.enum(["todo", "in_progress", "done"]).optional(),
  assigneeId: z.uuid().nullable().optional(),
  dueDate: z.iso.date().nullable().optional(),
});

export const metricInputSchema = z.object({
  kind: z.enum(METRIC_KINDS),
  promptId: optionalUuid,
  competitorId: optionalUuid,
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/)
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

export const commentInputSchema = z.object({ body: z.string().trim().min(1).max(4000) });
