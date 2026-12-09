import { defineJob } from "@statwide/jobs";
import { z } from "zod";

/** chatgpt_ads: ads shown inside ChatGPT; no official reporting API, so spend comes from report files. */
export const AD_PLATFORMS = ["google_ads", "meta", "linkedin", "chatgpt_ads"] as const;
export const PLATFORM_LABEL: Record<(typeof AD_PLATFORMS)[number], string> = {
  google_ads: "Google Ads",
  meta: "Meta Ads",
  linkedin: "LinkedIn Ads",
  chatgpt_ads: "ChatGPT Ads",
};
export const MAX_IMPORT_ROWS = 50_000;
/** Metrics and rules look at this many days ending on the latest imported day, and the window before. */
export const WINDOW_DAYS = 14;
/** A budget change may at most double the budget or cut it by 90% in one step. */
export const MAX_INCREASE = 2;
export const MAX_DECREASE = 0.1;

export const accountInputSchema = z.object({
  platform: z.enum(AD_PLATFORMS),
  name: z.string().trim().min(2).max(100),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Use a 3-letter currency code"),
});

const amount = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, "Enter an amount like 120 or 120.50");

export const budgetChangeSchema = z.object({
  campaign: z.string().trim().min(1).max(200),
  currentDailyBudget: amount,
  proposedDailyBudget: amount,
  reason: z.string().trim().min(5).max(500),
});

export const changeDecisionSchema = z.object({ decision: z.enum(["approved", "rejected"]) });

export const executeChangeJob = defineJob({
  name: "ads.execute-change",
  input: z.object({ changeId: z.uuid() }),
  // Never retried automatically: a timeout may hide a change the platform applied.
  retryLimit: 0,
  retryDelaySeconds: 60,
  timeoutSeconds: 120,
  concurrency: 2,
});
