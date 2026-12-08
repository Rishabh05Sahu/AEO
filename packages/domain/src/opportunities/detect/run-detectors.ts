import { withTenant } from "@acknowleg/db";
import { crawlerAccessResultSchema, robotsCheckJob } from "../../crawler-access/crawler-access.schema";
import { pageInventoryJob } from "../../website/page-inventory.schema";
import { findContentGaps } from "../../website/gaps/find-content-gaps";
import { computePromptVisibility } from "../../visibility/prompt-metrics";
import { loadAnswerFacts, metricValue } from "../measure";
import { fromContentGaps, fromCrawlerAccess, fromFactIssues, fromStaleClaims } from "./other-detectors";
import type { Candidate, OpportunityType } from "./types";
import { detectGaps, detectTrends } from "./visibility-detectors";

/** Same window as the Website tab's content gaps and the visibility overview. */
export const LOOKBACK_DAYS = 30;
const DAY = 86_400_000;

/**
 * Runs every detector for one brand from stored data. `ran` lists the types whose detector had
 * enough data to decide; only those may auto-resolve opportunities that are no longer detected.
 */
export async function runDetectors(
  organizationId: string,
  brandId: string,
  now = new Date(),
): Promise<{ candidates: Candidate[]; ran: Set<OpportunityType> } | null> {
  return withTenant(organizationId, async (tx) => {
    const brand = await tx.brand.findFirst({
      where: { id: brandId, organizationId },
      select: { id: true, name: true, aliases: true, domain: true },
    });
    if (!brand) return null;
    const [competitors, prompts, answers, issues, claims, inventory, robots] = await Promise.all([
      tx.competitor.findMany({ where: { brandId }, select: { id: true, name: true, aliases: true, domain: true } }),
      tx.prompt.findMany({ where: { brandId, isActive: true }, select: { id: true, text: true } }),
      loadAnswerFacts(tx, brandId, new Date(now.getTime() - LOOKBACK_DAYS * DAY), now),
      tx.factIssue.findMany({
        where: { brandId, status: "open" },
        select: {
          id: true,
          severity: true,
          excerpt: true,
          occurrences: true,
          lastSnapshotId: true,
          claim: { select: { text: true, type: true } },
        },
      }),
      tx.brandClaim.findMany({
        where: { brandId, isActive: true },
        select: { id: true, text: true, verifiedAt: true },
      }),
      tx.jobRun.findFirst({
        where: {
          organizationId,
          jobName: pageInventoryJob.name,
          status: "succeeded",
          input: { path: ["brandId"], equals: brandId },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      }),
      tx.jobRun.findFirst({
        where: {
          organizationId,
          jobName: robotsCheckJob.name,
          status: "succeeded",
          input: { path: ["brandId"], equals: brandId },
        },
        orderBy: { createdAt: "desc" },
        select: { output: true },
      }),
    ]);
    const ctx = { brandId, brandDomain: brand.domain, competitors, prompts, now };
    const ran = new Set<OpportunityType>(["publisher", "high_intent_prompt", "fact_issue", "stale_claim"]);
    const candidates: Candidate[] = [];

    const trends = detectTrends(answers, ctx);
    if (trends.ran)
      for (const type of ["visibility_decline", "competitor_gain", "citation_loss"] as const) ran.add(type);
    candidates.push(...trends.candidates, ...detectGaps(answers, ctx));
    candidates.push(...fromFactIssues(brandId, issues), ...fromStaleClaims(brandId, claims, now));

    if (inventory) {
      const pages = await tx.websitePage.findMany({
        where: { brandId, lastSeenRunId: inventory.id },
        select: { url: true, pageType: true },
      });
      const measured = answers.length > 0;
      const rate = (competitorId: string | null) =>
        measured
          ? metricValue(
              answers,
              competitorId ? { kind: "competitor_mention_rate", competitorId } : { kind: "brand_mention_rate" },
            ).value
          : null;
      const promptRows = computePromptVisibility(
        answers.map((a) => ({
          promptId: a.promptId,
          brandPosition: a.mentions.find((m) => m.competitorId === null)?.position ?? null,
          leadingCompetitor:
            competitors.find(
              (c) =>
                c.id ===
                [...a.mentions].sort((x, y) => x.position - y.position).find((m) => m.competitorId)?.competitorId,
            )?.name ?? null,
        })),
        prompts,
      );
      const gaps = findContentGaps({
        brand: { name: brand.name, aliases: brand.aliases, mentionRate: rate(null) },
        competitors: competitors.map((c) => ({ ...c, mentionRate: rate(c.id) })),
        pages,
        prompts: promptRows.map((p) => ({ ...p, topCompetitor: p.topCompetitor })),
      });
      candidates.push(...fromContentGaps(brandId, gaps, (key) => (key.startsWith("prompt:") ? key.slice(7) : null)));
      ran.add("missing_comparison").add("content_gap");
    }

    const access = robots ? crawlerAccessResultSchema.safeParse(robots.output) : null;
    if (access?.success) {
      candidates.push(...fromCrawlerAccess(brandId, access.data.crawlers));
      ran.add("crawler_blocked");
    }
    return { candidates, ran };
  });
}
