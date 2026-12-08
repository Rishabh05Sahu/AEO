import type { Tx } from "@acknowleg/db";
import type { PackContext } from "./evidence-pack";

export const EVIDENCE_WINDOW_DAYS = 30;
const MAX_PROMPTS = 3;
const MAX_DESCRIPTORS = 4;
const MAX_CONCERNS = 2;

type Fact = { text: string; link: string | null };
const pct = (part: number, total: number) => `${Math.round((part / total) * 100)}%`;

/** Facts from stored AI answers: visibility, prompts the competitor wins, and how answers describe it. */
export async function collectAnswerEvidence(tx: Tx, ctx: PackContext): Promise<Fact[]> {
  const since = new Date(Date.now() - EVIDENCE_WINDOW_DAYS * 86_400_000);
  const { brandId, brandName, competitor } = ctx;
  const brandPath = `brands/${brandId}`;
  const snapshots = await tx.answerSnapshot.findMany({
    where: { brandId, collectedAt: { gte: since } },
    orderBy: { collectedAt: "desc" },
    select: {
      id: true,
      promptRun: { select: { prompt: { select: { text: true } } } },
      mentions: { select: { competitorId: true } },
      sentiments: { where: { competitorId: competitor.id }, select: { label: true, descriptors: true, excerpt: true } },
    },
  });
  if (snapshots.length === 0) return [];
  const facts: Fact[] = [];
  const has = (s: (typeof snapshots)[number], id: string | null) => s.mentions.some((m) => m.competitorId === id);
  const theirs = snapshots.filter((s) => has(s, competitor.id)).length;
  const ours = snapshots.filter((s) => has(s, null)).length;
  facts.push({
    text: `In the last ${EVIDENCE_WINDOW_DAYS} days, ${competitor.name} was mentioned in ${pct(theirs, snapshots.length)} of ${snapshots.length} AI answers to tracked prompts; ${brandName} in ${pct(ours, snapshots.length)}.`,
    link: brandPath,
  });

  const lost = new Map<string, { won: number; total: number; answerId: string }>();
  for (const s of snapshots) {
    const prompt = s.promptRun.prompt.text;
    const entry = lost.get(prompt) ?? { won: 0, total: 0, answerId: s.id };
    entry.total += 1;
    if (has(s, competitor.id) && !has(s, null)) entry.won += 1;
    lost.set(prompt, entry);
  }
  for (const [prompt, e] of [...lost]
    .filter(([, e]) => e.won > 0)
    .sort((a, b) => b[1].won - a[1].won)
    .slice(0, MAX_PROMPTS)) {
    facts.push({
      text: `For the prompt "${prompt}", ${competitor.name} was mentioned without ${brandName} in ${e.won} of ${e.total} answers.`,
      link: `${brandPath}/answers/${e.answerId}`,
    });
  }

  const rated = snapshots.flatMap((s) => s.sentiments.map((r) => ({ ...r, answerId: s.id })));
  if (rated.length) {
    const count = (label: string) => rated.filter((r) => r.label === label).length;
    facts.push({
      text: `Of ${rated.length} analyzed AI answers, ${count("positive")} portrayed ${competitor.name} positively, ${count("neutral")} neutrally, ${count("negative")} negatively and ${count("mixed")} as mixed (model-estimated).`,
      link: brandPath,
    });
    const phrases = new Map<string, { n: number; answerId: string }>();
    for (const r of rated)
      for (const d of new Set(r.descriptors)) phrases.set(d, { n: (phrases.get(d)?.n ?? 0) + 1, answerId: r.answerId });
    for (const [phrase, p] of [...phrases].sort((a, b) => b[1].n - a[1].n).slice(0, MAX_DESCRIPTORS)) {
      facts.push({
        text: `AI answers describe ${competitor.name} as "${phrase}".`,
        link: `${brandPath}/answers/${p.answerId}`,
      });
    }
    for (const r of rated.filter((x) => x.label === "negative" || x.label === "mixed").slice(0, MAX_CONCERNS)) {
      facts.push({
        text: `An AI answer (${r.label}) said: "${r.excerpt.slice(0, 280)}"`,
        link: `${brandPath}/answers/${r.answerId}`,
      });
    }
  }
  return facts;
}
