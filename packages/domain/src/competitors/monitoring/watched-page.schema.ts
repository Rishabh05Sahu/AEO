import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

export const WATCHED_PAGE_KINDS = ["pricing", "features", "changelog", "integrations", "landing", "other"] as const;
export type WatchedPageKind = (typeof WATCHED_PAGE_KINDS)[number];

export const WATCHED_PAGE_KIND_LABELS: Record<WatchedPageKind, string> = {
  pricing: "Pricing",
  features: "Features",
  changelog: "Changelog",
  integrations: "Integrations",
  landing: "Landing page",
  other: "Other",
};

/** Our crawler's robots.txt product token (the user agent is "AcknowlegBot/<version> …"). */
export const ROBOTS_TOKEN = "AcknowlegBot";
/** Pages are re-read once a day. */
export const CHECK_INTERVAL_MS = 24 * 3_600_000;

export const addWatchedPageSchema = z.object({
  competitorId: z.uuid(),
  url: z
    .url({ protocol: /^https?$/ })
    .trim()
    .max(2000),
  kind: z.enum(WATCHED_PAGE_KINDS),
});

/** Fetches one watched page and records a snapshot and change when its text changed. */
export const checkPageJob = defineJob({
  name: "competitors.check-page",
  input: z.object({ pageId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 120,
  timeoutSeconds: 120,
  concurrency: 3,
});

export const checkPageOutputSchema = z.object({
  outcome: z.enum(["first", "changed", "unchanged", "blocked", "failed", "skipped"]),
  status: z.string(),
  added: z.number().int(),
  removed: z.number().int(),
  changeId: z.string().nullable(),
});

export type CheckPageOutput = z.infer<typeof checkPageOutputSchema>;
