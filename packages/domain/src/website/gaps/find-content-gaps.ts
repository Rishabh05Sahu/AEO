import type { PageType } from "../classify-page";
import { entitySlugs, keywords, pathSlug, slugContains, tokens } from "./keywords";

export type GapPriority = "high" | "medium" | "low";
export type GapKind = "competitor_page_missing" | "page_type_missing" | "prompt_uncovered";

export interface ContentGap {
  /** Stable key, e.g. "competitor:<id>". */
  key: string;
  kind: GapKind;
  priority: GapPriority;
  title: string;
  /** Why this was flagged, with the rule and any measured numbers. */
  reason: string;
  suggestion: string;
}

export interface GapInput {
  brand: { name: string; aliases: string[]; mentionRate: number | null };
  competitors: { id: string; name: string; aliases: string[]; domain: string | null; mentionRate: number | null }[];
  pages: { url: string; pageType: string }[];
  /** Prompts with at least one answer in the window. */
  prompts: {
    promptId: string;
    text: string;
    answers: number;
    brandMentionRate: number;
    topCompetitor: string | null;
  }[];
}

const COMPARISON_TYPES = new Set(["comparison", "alternatives"]);
/** Core page types; a type also counts as present when a URL contains one of its words. */
const CORE_TYPES: { type: PageType; words: string[]; priority: GapPriority; title: string; why: string }[] = [
  {
    type: "pricing",
    words: ["pricing", "plan"],
    priority: "medium",
    title: "No pricing page",
    why: "AI answers about cost and plans need a page to cite.",
  },
  {
    type: "case_study",
    words: ["customer", "case-study", "case-studie"],
    priority: "low",
    title: "No customer stories",
    why: "Customer proof is often cited when assistants recommend vendors.",
  },
  {
    type: "integration",
    words: ["integration"],
    priority: "low",
    title: "No integration pages",
    why: "Buyers ask whether a tool works with their stack.",
  },
];
const WEAK_PROMPT_RATE = 0.5;
const PRIORITY_ORDER: Record<GapPriority, number> = { high: 0, medium: 1, low: 2 };
const pct = (rate: number) => `${Math.round(rate * 100)}%`;

/** Deterministic content gaps from the page inventory and measured visibility. Pure. */
export function findContentGaps(input: GapInput): ContentGap[] {
  const pages = input.pages.map((p) => ({ ...p, slug: pathSlug(p.url) }));
  const gaps = [...competitorGaps(input, pages), ...pageTypeGaps(pages), ...promptGaps(input, pages)];
  return gaps.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
}

type SlugPage = { url: string; pageType: string; slug: string };

function competitorGaps(input: GapInput, pages: SlugPage[]): ContentGap[] {
  const brandRate = input.brand.mentionRate;
  return input.competitors.flatMap((competitor) => {
    const slugs = entitySlugs(competitor);
    const covered = pages.some(
      (page) =>
        slugs.some((slug) => slugContains(page.slug, slug)) &&
        (COMPARISON_TYPES.has(page.pageType) || slugContains(page.slug, "vs")),
    );
    if (covered) return [];
    const ahead = competitor.mentionRate !== null && brandRate !== null && competitor.mentionRate > brandRate;
    const measured =
      competitor.mentionRate !== null && brandRate !== null
        ? ` In tracked answers ${competitor.name} was mentioned in ${pct(competitor.mentionRate)} vs your ${pct(brandRate)}.`
        : "";
    return [
      {
        key: `competitor:${competitor.id}`,
        kind: "competitor_page_missing" as const,
        priority: ahead ? ("high" as const) : ("medium" as const),
        title: `No comparison page for ${competitor.name}`,
        reason: `No sitemap URL names ${competitor.name} in a comparison or alternatives page.${measured}`,
        suggestion: `Publish an honest comparison, e.g. /compare/${slugs[0] ?? "competitor"}, or a "${competitor.name} alternatives" page.`,
      },
    ];
  });
}

function pageTypeGaps(pages: SlugPage[]): ContentGap[] {
  const present = (core: (typeof CORE_TYPES)[number]) =>
    pages.some((p) => p.pageType === core.type || core.words.some((word) => slugContains(p.slug, word)));
  return CORE_TYPES.filter((core) => !present(core)).map((core) => ({
    key: `type:${core.type}`,
    kind: "page_type_missing" as const,
    priority: core.priority,
    title: core.title,
    reason: `No sitemap URL is a ${core.type.replace("_", " ")} page or contains "${core.words[0]}". ${core.why}`,
    suggestion: "If the page exists, make sure it is listed in your sitemap; otherwise consider creating it.",
  }));
}

function promptGaps(input: GapInput, pages: SlugPage[]): ContentGap[] {
  const names = [input.brand.name, ...input.brand.aliases, ...input.competitors.flatMap((c) => [c.name, ...c.aliases])];
  const pageTokens = pages.map((page) => new Set(tokens(page.slug)));
  return input.prompts.flatMap((prompt) => {
    if (prompt.brandMentionRate >= WEAK_PROMPT_RATE) return [];
    const words = keywords(prompt.text, names);
    if (words.length === 0) return [];
    const needed = Math.min(2, words.length);
    const matched = pageTokens.some((set) => words.filter((w) => set.has(w)).length >= needed);
    if (matched) return [];
    const leader = prompt.topCompetitor ? ` ${prompt.topCompetitor} was most often mentioned first.` : "";
    return [
      {
        key: `prompt:${prompt.promptId}`,
        kind: "prompt_uncovered" as const,
        priority: prompt.brandMentionRate === 0 ? ("high" as const) : ("medium" as const),
        title: `No page targets "${prompt.text}"`,
        reason: `You were mentioned in ${pct(prompt.brandMentionRate)} of ${prompt.answers} answers, and no sitemap URL contains ${needed === 1 ? "its key term" : "two of its key terms"} (${words.slice(0, 5).join(", ")}).${leader}`,
        suggestion:
          "Create or retitle a page that answers this question directly, using these terms in its URL and heading.",
      },
    ];
  });
}
