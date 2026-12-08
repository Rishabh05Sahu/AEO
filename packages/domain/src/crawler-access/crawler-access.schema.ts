import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

const RETRY_LIMIT = 2;
const RETRY_DELAY_SECONDS = 30;
const TIMEOUT_SECONDS = 60;
const CONCURRENCY = 5;

export const robotsCheckJob = defineJob({
  name: "website.robots-check",
  input: z.object({ brandId: z.uuid() }),
  retryLimit: RETRY_LIMIT,
  retryDelaySeconds: RETRY_DELAY_SECONDS,
  timeoutSeconds: TIMEOUT_SECONDS,
  concurrency: CONCURRENCY,
});

/**
 * How the robots.txt fetch resolved (RFC 9309 §2.3.1):
 * - found: directives evaluated;
 * - not_found: 4xx — crawlers may access everything;
 * - server_error: 5xx — compliant crawlers assume everything is disallowed.
 */
export const robotsFetchOutcome = z.enum(["found", "not_found", "server_error"]);

export const crawlerAccessResultSchema = z.object({
  domain: z.string(),
  url: z.string(),
  httpStatus: z.number().int(),
  outcome: robotsFetchOutcome,
  fetchedAt: z.iso.datetime(),
  storageKey: z.string().nullable(),
  crawlersReviewedOn: z.string(),
  crawlers: z.array(
    z.object({
      token: z.string(),
      operator: z.string(),
      purpose: z.string(),
      allowed: z.boolean(),
      matchedGroup: z.enum(["specific", "wildcard", "none"]),
      rule: z.string().nullable(),
    }),
  ),
});

export type CrawlerAccessResult = z.infer<typeof crawlerAccessResultSchema>;
