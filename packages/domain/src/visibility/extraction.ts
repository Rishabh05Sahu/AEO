/**
 * Pure extraction of tracked entities and cited sources from an answer. No I/O.
 * Matching is deliberately literal (names, aliases, domains with word boundaries) so every
 * mention is explainable by the text itself; semantic matching is a later, labelled addition.
 */

export interface TrackedEntity {
  /** null = the brand being monitored; otherwise the competitor id. */
  competitorId: string | null;
  name: string;
  aliases: string[];
  domain: string | null;
}

export interface ExtractedMention {
  competitorId: string | null;
  entityName: string;
  position: number;
  firstOffset: number;
  occurrences: number;
  matchedText: string;
}

const MIN_TERM_LENGTH = 2;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termsFor(entity: TrackedEntity): string[] {
  const terms = [entity.name, ...entity.aliases, ...(entity.domain ? [entity.domain] : [])];
  return [...new Set(terms.map((term) => term.trim()).filter((term) => term.length >= MIN_TERM_LENGTH))];
}

// Scripts written without spaces between words: a neighbouring character there is not part of the
// same word, so "Acmeは" and "使用Acme的" still mention Acme (A7).
const NO_SPACE_SCRIPTS = String.raw`\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}`;
const WORD_CHAR = String.raw`(?:(?![${NO_SPACE_SCRIPTS}])[\p{L}\p{N}\p{M}])`;

function findOccurrences(text: string, term: string): { index: number; match: string }[] {
  // Letters, digits and combining marks must not touch the term ("Acme" ≠ "Acmesoft").
  const pattern = new RegExp(`(?<!${WORD_CHAR})${escapeRegExp(term)}(?!${WORD_CHAR})`, "giu");
  return [...text.matchAll(pattern)].map((match) => ({ index: match.index, match: match[0] }));
}

/** Overlapping matches (e.g. "Acme" inside "Acme Analytics") count once, keeping the longest. */
function withoutOverlaps(hits: { index: number; match: string }[]) {
  const sorted = [...hits].sort((a, b) => a.index - b.index || b.match.length - a.match.length);
  const kept: { index: number; match: string }[] = [];
  for (const hit of sorted) {
    const previous = kept.at(-1);
    if (previous && hit.index < previous.index + previous.match.length) continue;
    kept.push(hit);
  }
  return kept;
}

export function extractMentions(text: string, entities: TrackedEntity[]): ExtractedMention[] {
  const found: Omit<ExtractedMention, "position">[] = [];
  for (const entity of entities) {
    const hits = withoutOverlaps(termsFor(entity).flatMap((term) => findOccurrences(text, term)));
    const first = hits[0];
    if (!first) continue;
    found.push({
      competitorId: entity.competitorId,
      entityName: entity.name,
      firstOffset: first.index,
      occurrences: hits.length,
      matchedText: first.match,
    });
  }
  return found
    .sort((a, b) => a.firstOffset - b.firstOffset)
    .map((mention, index) => ({ ...mention, position: index + 1 }));
}

export interface CitationInput {
  url: string;
  title: string | null;
  inline: boolean;
}

export interface ClassifiedCitation extends CitationInput {
  domain: string;
  position: number;
  owner: "brand" | "competitor" | "other";
  competitorId: string | null;
}

export function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function belongsTo(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function classifyCitations(
  citations: CitationInput[],
  brandDomain: string,
  competitors: { id: string; domain: string | null }[],
): ClassifiedCitation[] {
  const classified: ClassifiedCitation[] = [];
  for (const citation of citations) {
    const domain = hostnameOf(citation.url);
    if (!domain) continue;
    const competitor = competitors.find((c) => c.domain && belongsTo(domain, c.domain));
    const owner = belongsTo(domain, brandDomain) ? "brand" : competitor ? "competitor" : "other";
    classified.push({
      ...citation,
      domain,
      position: classified.length + 1,
      owner,
      competitorId: owner === "competitor" && competitor ? competitor.id : null,
    });
  }
  return classified;
}
