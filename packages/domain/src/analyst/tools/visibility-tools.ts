import { withTenant } from "@acknowleg/db";
import { assertPermission } from "@acknowleg/tenancy";
import { z } from "zod";
import { requireBrand } from "../../brands/brand.service";
import { getVisibilityOverview, listRecentChanges } from "../../visibility";
import { day, pct, quote, type AnalystTool } from "./types";

const none = z.object({});

export const visibilityOverviewTool: AnalystTool<typeof none> = {
  spec: {
    name: "visibility_overview",
    description:
      "Mention rate, share of voice and average position of the brand and each competitor, and the most cited domains, over the last 30 days.",
    args: [],
  },
  args: none,
  async run(ctx, brandId) {
    const o = await getVisibilityOverview(ctx, brandId);
    if (o.totalAnswers === 0)
      return {
        count: 0,
        facts: [`No AI answers were collected in the last ${o.windowDays} days.`],
        link: `brands/${brandId}`,
      };
    return {
      count: o.totalAnswers,
      link: `brands/${brandId}`,
      facts: [
        `${o.totalAnswers} AI answers were collected in the last ${o.windowDays} days.`,
        ...o.entities.map(
          (e) =>
            `${e.name}${e.competitorId ? " (competitor)" : " (your brand)"}: mentioned in ${pct(e.mentionRate)} of answers (${e.answersMentioned}), share of voice ${pct(e.shareOfVoice)}, average position ${e.averagePosition ?? "n/a"}.`,
        ),
        ...o.topDomains.slice(0, 8).map((d) => `Cited domain ${d.domain} (${d.owner}): ${d.citations} citations.`),
        ...o.engines.map(
          (e) => `Engine ${e.engine}: ${e.answers} answers, brand mentioned in ${pct(e.brandMentionRate)}.`,
        ),
      ],
    };
  },
};

export const promptVisibilityTool: AnalystTool<typeof none> = {
  spec: {
    name: "prompt_visibility",
    description:
      "For each tracked prompt (buyer question): answers collected, how often the brand is mentioned, and which competitor leads. Last 30 days.",
    args: [],
  },
  args: none,
  async run(ctx, brandId) {
    const o = await getVisibilityOverview(ctx, brandId);
    const rows = [...o.prompts].sort((a, b) => a.brandMentionRate - b.brandMentionRate).slice(0, 20);
    return {
      count: rows.length,
      link: `brands/${brandId}/prompts`,
      facts: rows.length
        ? rows.map(
            (p) =>
              `Prompt ${quote(p.text, 150)}: ${p.answers} answers, brand mentioned in ${pct(p.brandMentionRate)}${p.topCompetitor ? `, most often led by ${p.topCompetitor}` : ""}.`,
          )
        : ["No prompt has answers in the last 30 days."],
    };
  },
};

export const recentChangesTool: AnalystTool<typeof none> = {
  spec: {
    name: "recent_answer_changes",
    description:
      "Recent changes between consecutive answers to the same prompt: the brand appearing, disappearing or moving, and competitors added or removed.",
    args: [],
  },
  args: none,
  async run(ctx, brandId) {
    const changes = (await listRecentChanges(ctx, brandId)).slice(0, 15);
    return {
      count: changes.length,
      link: `brands/${brandId}`,
      facts: changes.length
        ? changes.map(
            (c) =>
              `${day(c.createdAt)} on ${c.engine} for ${quote(c.promptText, 120)}: ${c.kind.replaceAll("_", " ")}; brand position ${c.brandPositionBefore ?? "absent"} → ${c.brandPositionAfter ?? "absent"}${c.competitorsAdded.length ? `; competitors added: ${c.competitorsAdded.join(", ")}` : ""}${c.competitorsRemoved.length ? `; removed: ${c.competitorsRemoved.join(", ")}` : ""}.`,
          )
        : ["No answer changes recorded."],
    };
  },
};

const searchArgs = z.object({ query: z.string().trim().min(2).max(80) });

/** Answers containing a word or phrase. Answer text is third-party content, returned as quotes. */
export const searchAnswersTool: AnalystTool<typeof searchArgs> = {
  spec: {
    name: "search_answers",
    description: "Find up to 5 recent AI answers containing a word or phrase, with a short quote around it.",
    args: [{ name: "query", description: "word or phrase to find, e.g. a competitor or feature name" }],
  },
  args: searchArgs,
  async run(ctx, brandId, { query }) {
    assertPermission(ctx, "visibility:read");
    const rows = await withTenant(ctx.organizationId, async (tx) => {
      await requireBrand(tx, ctx, brandId);
      return tx.answerSnapshot.findMany({
        where: { brandId, answerText: { contains: query, mode: "insensitive" } },
        orderBy: { collectedAt: "desc" },
        take: 5,
        select: {
          id: true,
          engine: true,
          collectedAt: true,
          answerText: true,
          promptRun: { select: { prompt: { select: { text: true } } } },
        },
      });
    });
    return {
      count: rows.length,
      link: `brands/${brandId}`,
      facts: rows.length
        ? rows.map((r) => {
            const at = r.answerText.toLowerCase().indexOf(query.toLowerCase());
            const excerpt = r.answerText.slice(Math.max(0, at - 120), at + query.length + 180);
            return `Answer ${r.id} (${r.engine}, ${day(r.collectedAt)}) to ${quote(r.promptRun.prompt.text, 120)} says: ${quote(excerpt)}`;
          })
        : [`No recent answer contains ${quote(query, 80)}.`],
    };
  },
};
