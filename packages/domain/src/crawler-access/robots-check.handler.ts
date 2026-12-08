import { withTenant } from "@acknowleg/db";
import { BlockedDestinationError, ResponseTooLargeError, safeFetch } from "@acknowleg/http";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { getStorage, tenantKey } from "@acknowleg/storage";
import { AI_CRAWLERS, AI_CRAWLERS_REVIEWED_ON } from "./ai-crawlers";
import { robotsCheckJob, type CrawlerAccessResult } from "./crawler-access.schema";
import { evaluateRobots, parseRobots } from "./robots";

const MAX_ROBOTS_BYTES = 512_000;
const ROOT_PATH = "/";

function outcomeFor(status: number): CrawlerAccessResult["outcome"] {
  if (status >= 500) return "server_error";
  if (status >= 400) return "not_found";
  return "found";
}

/** Fetches a brand's robots.txt from a worker, stores the raw file and evaluates AI crawler access. */
export const robotsCheckRegistration = registerJob(robotsCheckJob, async ({ organizationId, jobRunId, input, log }) => {
  const brand = await withTenant(organizationId, (tx) =>
    tx.brand.findFirst({ where: { id: input.brandId, organizationId }, select: { domain: true } }),
  );
  if (!brand) throw new NonRetryableJobError("Brand no longer exists");

  const url = `https://${brand.domain}/robots.txt`;
  const response = await safeFetch(url, { maxBytes: MAX_ROBOTS_BYTES }).catch((error: unknown) => {
    if (error instanceof BlockedDestinationError || error instanceof ResponseTooLargeError) {
      throw new NonRetryableJobError(error.message);
    }
    throw error;
  });

  const outcome = outcomeFor(response.status);
  let storageKey: string | null = null;
  if (outcome === "found") {
    storageKey = tenantKey(organizationId, "robots", `${jobRunId}.txt`);
    await getStorage().put(storageKey, response.body, "text/plain");
  }

  const groups = outcome === "found" ? parseRobots(new TextDecoder().decode(response.body)) : [];
  const crawlers = AI_CRAWLERS.map((crawler) => {
    const decision =
      outcome === "server_error"
        ? { allowed: false, matchedGroup: "none" as const, rule: null }
        : evaluateRobots(groups, crawler.token, ROOT_PATH);
    return { ...crawler, ...decision };
  });

  log.info({ status: response.status, outcome }, "robots.txt evaluated");
  const result: CrawlerAccessResult = {
    domain: brand.domain,
    url: response.finalUrl,
    httpStatus: response.status,
    outcome,
    fetchedAt: new Date().toISOString(),
    storageKey,
    crawlersReviewedOn: AI_CRAWLERS_REVIEWED_ON,
    crawlers,
  };
  return result;
});
