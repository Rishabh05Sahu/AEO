import { z } from "zod";
import { getCompetitorPricing } from "../../competitors/pricing/pricing.service";
import { getFactCheck } from "../../factcheck/factcheck.service";
import { listOpportunities } from "../../opportunities/opportunity.service";
import { listProjects } from "../../opportunities/project-query.service";
import { getContentGaps } from "../../website/gaps/content-gaps.service";
import { day, quote, type AnalystTool } from "./types";

const none = z.object({});

export const opportunitiesTool: AnalystTool<typeof none> = {
  spec: {
    name: "open_opportunities",
    description:
      "The highest-scoring open opportunities detected for the brand, with the rule and numbers behind each.",
    args: [],
  },
  args: none,
  async run(ctx, brandId) {
    const open = (await listOpportunities(ctx, brandId)).opportunities.filter((o) => o.status === "open").slice(0, 10);
    return {
      count: open.length,
      link: `brands/${brandId}/opportunities`,
      facts: open.length
        ? open.map(
            (o) => `Opportunity (score ${o.score}, ${o.type}): ${o.title}. ${o.reason} Suggested: ${o.suggestion}`,
          )
        : ["No open opportunities."],
    };
  },
};

export const factIssuesTool: AnalystTool<typeof none> = {
  spec: {
    name: "fact_issues",
    description: "Open FactCheck issues: statements in AI answers that contradict the brand's registered claims.",
    args: [],
  },
  args: none,
  async run(ctx, brandId) {
    const data = await getFactCheck(ctx, brandId);
    const open = data.issues.filter((i) => i.status === "open").slice(0, 10);
    return {
      count: open.length,
      link: `brands/${brandId}/facts`,
      facts: [
        `${data.checkedAnswers} answers were checked against ${data.claims.filter((c) => c.isActive).length} active claims.`,
        ...open.map(
          (i) =>
            `${i.severity} priority issue in ${i.occurrences} answer(s): AI said ${quote(i.excerpt, 200)}, contradicting the claim ${quote(i.claim.text, 200)}.`,
        ),
      ],
    };
  },
};

export const competitorPricingTool: AnalystTool<typeof none> = {
  spec: {
    name: "competitor_pricing",
    description: "Competitors' current plans and prices from their watched pricing pages, and recent price changes.",
    args: [],
  },
  args: none,
  async run(ctx, brandId) {
    const data = await getCompetitorPricing(ctx, brandId);
    const plans = data.pages.flatMap((p) =>
      (p.extraction?.plans ?? []).map(
        (plan) =>
          `${p.competitorName} plan ${quote(plan.name, 60)}: ${plan.priceText ?? plan.kind} (page checked ${p.snapshotAt ? day(p.snapshotAt) : "never"}).`,
      ),
    );
    const changes = data.changes
      .slice(0, 10)
      .map(
        (c) =>
          `${day(c.detectedAt)}: ${c.page.competitor.name} ${c.kind.replaceAll("_", " ")} for plan ${quote(c.planName, 60)} (${c.beforeText ?? "none"} → ${c.afterText ?? "none"}).`,
      );
    return {
      count: plans.length + data.changes.length,
      link: `brands/${brandId}/competitors`,
      facts:
        plans.length || changes.length
          ? [...plans.slice(0, 30), ...changes]
          : ["No competitor pricing pages are watched."],
    };
  },
};

export const contentGapsTool: AnalystTool<typeof none> = {
  spec: {
    name: "content_gaps",
    description:
      "Pages competitors have that the brand lacks, and buyer questions no brand page covers, from the latest page inventory.",
    args: [],
  },
  args: none,
  async run(ctx, brandId) {
    const report = await getContentGaps(ctx, brandId);
    if (!report.hasInventory)
      return { count: 0, link: `brands/${brandId}/website`, facts: ["No page inventory has been built yet."] };
    return {
      count: report.gaps.length,
      link: `brands/${brandId}/website`,
      facts: report.gaps.length
        ? report.gaps.slice(0, 12).map((g) => `${g.priority} priority gap: ${g.title}. ${g.reason}`)
        : ["No content gaps found."],
    };
  },
};

export const projectsTool: AnalystTool<typeof none> = {
  spec: {
    name: "projects",
    description: "The brand's projects with status and task progress.",
    args: [],
  },
  args: none,
  async run(ctx, brandId) {
    const projects = (await listProjects(ctx, brandId)).slice(0, 15);
    return {
      count: projects.length,
      link: `brands/${brandId}/projects`,
      facts: projects.length
        ? projects.map(
            (p) =>
              `Project ${quote(p.name, 100)} (${p.status}): ${p.done} of ${p.tasks} tasks done${p.dueDate ? `, due ${day(p.dueDate)}` : ""}.`,
          )
        : ["No projects yet."],
    };
  },
};
