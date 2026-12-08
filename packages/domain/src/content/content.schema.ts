import { CONTENT_TYPES } from "@acknowleg/answer-engines";
import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

export const MAX_BODY_CHARS = 100_000;

const lines = (max: number, maxLength: number) =>
  z
    .array(z.string().trim().max(maxLength))
    .max(max * 2)
    .transform((items) => items.filter(Boolean).slice(0, max));

/** CNT-07: what to write, for whom, and which prompts and questions it must answer. */
export const briefInputSchema = z
  .object({
    type: z.enum(CONTENT_TYPES),
    title: z.string().trim().min(3).max(200),
    audience: z.string().trim().max(200).optional(),
    promptIds: z.array(z.uuid()).max(20).default([]),
    questions: lines(10, 300).default([]),
    outline: lines(15, 150).default([]),
    competitorId: z.uuid().optional(),
  })
  .refine((brief) => brief.type !== "comparison" || brief.competitorId, {
    message: "Choose the competitor to compare with",
    path: ["competitorId"],
  });
export type BriefInput = z.output<typeof briefInputSchema>;

/** The brief as stored on the document (prompt texts are resolved at generation time). */
export const storedBriefSchema = z.object({
  audience: z.string().nullable(),
  promptIds: z.array(z.string()),
  questions: z.array(z.string()),
  outline: z.array(z.string()),
});

export const versionInputSchema = z.object({
  body: z
    .string()
    .max(MAX_BODY_CHARS)
    .refine((body) => body.trim().length > 0, "The draft is empty"),
  metaDescription: z.string().trim().max(300).default(""),
});

export const reviewDecisionSchema = z.object({
  decision: z.enum(["approved", "changes_requested"]),
  comment: z.string().trim().max(2000).optional(),
});

export const connectionInputSchema = z.object({
  siteUrl: z
    .url({ protocol: /^https?$/ })
    .max(500)
    .transform((url) => url.replace(/\/+$/, "")),
  username: z.string().trim().min(1).max(100),
  applicationPassword: z.string().trim().min(8).max(200),
});

export const publishInputSchema = z
  .object({
    connectionId: z.uuid(),
    mode: z.enum(["draft", "publish", "schedule"]),
    scheduledFor: z.iso.datetime({ offset: true, local: true }).optional(),
    versionId: z.uuid().optional(),
  })
  .refine((input) => input.mode !== "schedule" || input.scheduledFor, {
    message: "Choose when to publish",
    path: ["scheduledFor"],
  });

export const generateDraftJob = defineJob({
  name: "content.generate-draft",
  input: z.object({ documentId: z.uuid(), requestedById: z.uuid().nullable() }),
  retryLimit: 1,
  retryDelaySeconds: 60,
  timeoutSeconds: 300,
  concurrency: 2,
});

export const verifyConnectionJob = defineJob({
  name: "content.verify-cms",
  input: z.object({ connectionId: z.uuid() }),
  retryLimit: 0,
  retryDelaySeconds: 30,
  timeoutSeconds: 60,
  concurrency: 2,
});

export const publishJob = defineJob({
  name: "content.publish",
  input: z.object({ publicationId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 30,
  timeoutSeconds: 120,
  concurrency: 2,
});
