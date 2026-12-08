import { clampScore, pct, type AnswerFacts, type Candidate } from "./types";

/** Each comparison window is this long; the previous window is the one before it. */
export const WINDOW_DAYS = 7;
/** Below this many answers in either window a change is noise, so no trend detector runs. */
export const MIN_WINDOW_ANSWERS = 10;
/** A change of 10 percentage points or more is reported. */
const MIN_CHANGE = 0.1;
const DAY = 86_400_000;

export interface VisibilityContext {
  brandId: string;
  brandDomain: string;
  competitors: { id: string; name: string }[];
  prompts: { id: string; text: string }[];
  now: Date;
}

export function splitWindows(answers: AnswerFacts[], now: Date) {
  const start = now.getTime() - WINDOW_DAYS * DAY;
  const previousStart = start - WINDOW_DAYS * DAY;
  return {
    current: answers.filter((a) => a.collectedAt.getTime() > start),
    previous: answers.filter((a) => a.collectedAt.getTime() > previousStart && a.collectedAt.getTime() <= start),
  };
}

const rateOf = (answers: AnswerFacts[], hit: (a: AnswerFacts) => boolean) =>
  answers.length ? answers.filter(hit).length / answers.length : 0;
const mentions = (competitorId: string | null) => (a: AnswerFacts) =>
  a.mentions.some((m) => m.competitorId === competitorId);
const cites = (domain: string) => (a: AnswerFacts) => a.citations.some((c) => c.domain === domain);

/**
 * AGT-03/04/05: week-over-week changes in brand mention rate, competitor mention rate and the
 * share of answers citing the brand's domain. Score = 40 + 2 × change in points (capped at 100).
 */
export function detectTrends(
  answers: AnswerFacts[],
  ctx: VisibilityContext,
): { ran: boolean; candidates: Candidate[] } {
  const { current, previous } = splitWindows(answers, ctx.now);
  if (current.length < MIN_WINDOW_ANSWERS || previous.length < MIN_WINDOW_ANSWERS)
    return { ran: false, candidates: [] };
  const counts = `${previous.length} answers the week before, ${current.length} this week`;
  const visibility = { label: "Visibility dashboard", link: `brands/${ctx.brandId}` };
  const candidates: Candidate[] = [];

  const brandBefore = rateOf(previous, mentions(null));
  const brandNow = rateOf(current, mentions(null));
  if (brandBefore - brandNow >= MIN_CHANGE) {
    const lost = ctx.prompts.filter((p) => {
      const before = previous.filter((a) => a.promptId === p.id);
      const now = current.filter((a) => a.promptId === p.id);
      return now.length > 0 && before.some(mentions(null)) && !now.some(mentions(null));
    });
    candidates.push({
      type: "visibility_decline",
      key: "brand",
      title: `AI mentions of your brand fell from ${pct(brandBefore)} to ${pct(brandNow)}`,
      reason: `Brand mention rate dropped ${Math.round((brandBefore - brandNow) * 100)} points week over week (${counts}).${lost.length ? ` Lost entirely on ${lost.length} prompt(s).` : ""}`,
      suggestion: "Open the answers for the lost prompts, see who replaced you and which sources were cited.",
      score: clampScore(40 + (brandBefore - brandNow) * 200),
      evidence: [
        visibility,
        ...lost.slice(0, 5).map((p) => ({ label: `Lost: “${p.text}”`, link: `brands/${ctx.brandId}/prompts` })),
      ],
      metric: { kind: "brand_mention_rate" },
    });
  }

  for (const competitor of ctx.competitors) {
    const before = rateOf(previous, mentions(competitor.id));
    const now = rateOf(current, mentions(competitor.id));
    if (now - before >= MIN_CHANGE && now >= brandNow) {
      candidates.push({
        type: "competitor_gain",
        key: `competitor:${competitor.id}`,
        title: `${competitor.name} is gaining in AI answers: ${pct(before)} → ${pct(now)}`,
        reason: `${competitor.name}'s mention rate rose ${Math.round((now - before) * 100)} points week over week and is at or above yours (${pct(brandNow)}); ${counts}.`,
        suggestion: `Check ${competitor.name}'s recent page and pricing changes and the sources answers cite for them.`,
        score: clampScore(40 + (now - before) * 200),
        evidence: [visibility, { label: `${competitor.name} profile`, link: `brands/${ctx.brandId}/competitors` }],
        metric: { kind: "competitor_mention_rate", competitorId: competitor.id },
      });
    }
  }

  const domain = ctx.brandDomain.toLowerCase();
  const citedBefore = rateOf(previous, cites(domain));
  const citedNow = rateOf(current, cites(domain));
  if (citedBefore >= 0.15 && citedNow <= citedBefore / 2) {
    candidates.push({
      type: "citation_loss",
      key: `domain:${domain}`,
      title: `Answers cite ${domain} less: ${pct(citedBefore)} → ${pct(citedNow)} of answers`,
      reason: `The share of answers citing your domain at least halved week over week (${counts}).`,
      suggestion: "Compare which of your pages were cited before and which sources replaced them; refresh those pages.",
      score: clampScore(40 + (citedBefore - citedNow) * 200),
      evidence: [visibility],
      metric: { kind: "domain_citation_rate", domain },
    });
  }
  return { ran: true, candidates };
}

const HIGH_INTENT =
  /\b(best|top|vs\.?|versus|alternatives?|pricing|price|prices|cost|costs|compare|comparison|reviews?|recommend(ed)?|cheapest)\b/i;

/**
 * AGT-09/11 over the last 30 days. Publisher: a third-party domain cited in at least 3 answers
 * that mention a competitor but not you (score 30 + 10 per answer, top 5). High-intent prompt: a
 * buying-intent question (keyword rule) with 3+ answers where you appear in under half
 * (score 40 + 50 × share of answers missing you).
 */
export function detectGaps(answers: AnswerFacts[], ctx: VisibilityContext): Candidate[] {
  const candidates: Candidate[] = [];
  const losing = answers.filter((a) => !a.mentions.some((m) => m.competitorId === null) && a.mentions.length > 0);
  const byDomain = new Map<string, number>();
  for (const answer of losing) {
    for (const domain of new Set(answer.citations.filter((c) => c.owner === "other").map((c) => c.domain))) {
      byDomain.set(domain, (byDomain.get(domain) ?? 0) + 1);
    }
  }
  [...byDomain]
    .filter(([, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .forEach(([domain, count]) =>
      candidates.push({
        type: "publisher",
        key: `domain:${domain}`,
        title: `Get covered on ${domain}`,
        reason: `${domain} was cited in ${count} answers from the last 30 days that recommend a competitor but not you.`,
        suggestion: `Find the ${domain} pages answers cite and pursue a listing, review, guest article or correction there.`,
        score: clampScore(30 + count * 10),
        evidence: [{ label: domain, link: `https://${domain}` }],
        metric: { kind: "brand_mention_rate" },
      }),
    );

  for (const prompt of ctx.prompts.filter((p) => HIGH_INTENT.test(p.text))) {
    const forPrompt = answers.filter((a) => a.promptId === prompt.id);
    if (forPrompt.length < 3) continue;
    const rate = rateOf(forPrompt, mentions(null));
    if (rate >= 0.5) continue;
    const rivals = new Map<string, number>();
    for (const a of forPrompt)
      for (const m of a.mentions) if (m.competitorId) rivals.set(m.competitorId, (rivals.get(m.competitorId) ?? 0) + 1);
    const top = [...rivals].sort((a, b) => b[1] - a[1])[0];
    const rival = top ? ctx.competitors.find((c) => c.id === top[0])?.name : undefined;
    candidates.push({
      type: "high_intent_prompt",
      key: `prompt:${prompt.id}`,
      title: `Win the buying question “${prompt.text}”`,
      reason: `You appear in ${pct(rate)} of ${forPrompt.length} answers from the last 30 days${rival ? `; ${rival} appears in ${top![1]}` : ""}. Buying intent is detected by keywords in the question.`,
      suggestion:
        "Publish or improve a page that answers this question directly, with your pricing and comparison facts.",
      score: clampScore(40 + (1 - rate) * 50),
      evidence: [{ label: "Prompt visibility", link: `brands/${ctx.brandId}/prompts` }],
      metric: { kind: "prompt_mention_rate", promptId: prompt.id },
    });
  }
  return candidates;
}
