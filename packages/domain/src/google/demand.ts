import { keywords } from "../website/gaps/keywords";

/**
 * A6 search demand from the brand's own Search Console: for each tracked prompt, the Google
 * searches whose every distinctive word appears in the prompt (literal and explainable: "these
 * words are in that prompt"). Searches naming the brand are branded demand and are left out, as is
 * any search without a distinctive word. Pure.
 */
export const DEMAND_VERSION = "search-demand-v1";
export const MAX_MATCHES_SHOWN = 5;
export const MAX_UNTRACKED = 15;

export interface QueryRow {
  query: string;
  clicks: number;
  impressions: number;
  position: number;
}

export interface PromptDemand {
  promptId: string;
  text: string;
  impressions: number;
  clicks: number;
  queries: number;
  topQueries: QueryRow[];
}

export function buildSearchDemand(input: {
  prompts: { id: string; text: string }[];
  queries: QueryRow[];
  /** Brand name and aliases: searches containing them are branded. */
  brandTerms: string[];
}) {
  const brandWords = new Set(input.brandTerms.flatMap((t) => keywords(t)));
  const branded = (q: string) => {
    const lower = q.toLowerCase();
    return (
      input.brandTerms.some((t) => t.trim().length >= 3 && lower.includes(t.toLowerCase().trim())) ||
      keywords(q).some((w) => brandWords.has(w))
    );
  };
  const generic = input.queries
    .filter((q) => !branded(q.query))
    .map((q) => ({ ...q, words: keywords(q.query) }))
    .filter((q) => q.words.length > 0);
  const matched = new Set<string>();
  const prompts: PromptDemand[] = input.prompts.map((p) => {
    const words = new Set(keywords(p.text));
    const hits = generic.filter((q) => q.words.every((w) => words.has(w)));
    for (const h of hits) matched.add(h.query);
    const sorted = hits.sort((a, b) => b.impressions - a.impressions);
    return {
      promptId: p.id,
      text: p.text,
      impressions: hits.reduce((s, h) => s + h.impressions, 0),
      clicks: hits.reduce((s, h) => s + h.clicks, 0),
      queries: hits.length,
      topQueries: sorted.slice(0, MAX_MATCHES_SHOWN).map(({ words: _w, ...q }) => q),
    };
  });
  const untracked = generic
    .filter((q) => !matched.has(q.query) && q.words.length >= 2)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, MAX_UNTRACKED)
    .map(({ words: _w, ...q }) => q);
  const brandedImpressions = input.queries.filter((q) => branded(q.query)).reduce((s, q) => s + q.impressions, 0);
  return {
    prompts: prompts.sort((a, b) => b.impressions - a.impressions),
    untracked,
    brandedImpressions,
    totalImpressions: input.queries.reduce((s, q) => s + q.impressions, 0),
    version: DEMAND_VERSION,
  };
}
