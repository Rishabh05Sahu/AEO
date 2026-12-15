import { defineJob } from "@statwide/jobs";
import { z } from "zod";

export const LEAD_STATUSES = ["new", "contacted", "qualified", "won", "lost", "spam"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const AI_TOUCHES = ["direct", "assisted", "none"] as const;
export type AiTouch = (typeof AI_TOUCHES)[number];

/** A second submission of the same email on the same site within this window updates the first. */
export const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
export const MAX_EXTRA_FIELDS = 20;
export const MAX_FIELD_LENGTH = 500;
export const LIST_LIMIT = 500;

const text = (max: number) => z.string().trim().max(max).optional();

/**
 * One form submission from the tracking script (text/plain JSON). `a` is absent when the browser
 * asks not to be tracked; `hp` is a honeypot that real visitors never fill.
 */
export const submitLeadSchema = z.object({
  k: z.string().max(40),
  a: z
    .string()
    .regex(/^[A-Za-z0-9-]{8,64}$/)
    .optional(),
  u: z.url().max(2000),
  f: text(100),
  email: z.string().trim().max(254),
  name: text(200),
  phone: text(50),
  company: text(200),
  message: text(5000),
  fields: z.record(z.string().max(100), z.unknown()).optional(),
  hp: z.string().max(500).optional(),
  // The visitor ticked a WhatsApp opt-in (a checkbox named whatsapp_opt_in, or agp.lead({ whatsappOptIn })).
  wa: z.boolean().optional(),
});
export type SubmitLeadInput = z.infer<typeof submitLeadSchema>;

export const leadFilterSchema = z.object({
  aiTouch: z.enum(AI_TOUCHES).optional(),
  status: z.enum(LEAD_STATUSES).optional(),
  /** C2.4: "me" = leads I own, "none" = unassigned. */
  owner: z.enum(["me", "none"]).optional(),
  days: z.coerce.number().int().min(1).max(365).default(90),
});

export const notifySalesJob = defineJob({
  name: "leads.notify-sales",
  input: z.object({ leadId: z.uuid() }),
  retryLimit: 3,
  retryDelaySeconds: 60,
  timeoutSeconds: 120,
  concurrency: 4,
});

export const pushCrmJob = defineJob({
  name: "leads.push-crm",
  input: z.object({ leadId: z.uuid() }),
  retryLimit: 5,
  retryDelaySeconds: 120,
  timeoutSeconds: 120,
  concurrency: 2,
});
