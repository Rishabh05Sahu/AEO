import type { BattlecardSection, DraftBullet, EvidenceItem } from "@acknowleg/answer-engines";

const MAX_BULLET_CHARS = 300;
const MAX_PER_SECTION = 5;

export interface VerifiedBullet {
  section: BattlecardSection;
  text: string;
  cites: string[];
}

export type DropReason = "no_valid_citation" | "unsupported_number" | "too_long" | "section_full";

/** Numbers as written, normalized ("1,200" → "1200", "49.00" → "49"), so "$49" matches "$49/month". */
export function numbersIn(text: string): string[] {
  // A digit inside a word ("B2B", "GPT4", "v2") is a name, not a number; "10x" and "24h" are numbers.
  return (text.match(/(?<!\p{L})\d+(?:[.,]\d+)*/gu) ?? []).map((raw) => {
    const plain = raw.replace(/,(?=\d{3}\b)/g, "");
    return plain.includes(".") ? String(Number(plain)) : plain;
  });
}

/**
 * Keeps bullets that cite at least one known evidence item and whose every number appears in the
 * evidence they cite; caps length and bullets per section. Unknown citations are removed from a
 * bullet; a bullet left with none is dropped. Nothing is rewritten.
 */
export function verifyBattlecard(
  evidence: EvidenceItem[],
  bullets: DraftBullet[],
): { bullets: VerifiedBullet[]; dropped: Record<DropReason, number> } {
  const byId = new Map(evidence.map((item) => [item.id, item]));
  const kept: VerifiedBullet[] = [];
  const dropped: Record<DropReason, number> = {
    no_valid_citation: 0,
    unsupported_number: 0,
    too_long: 0,
    section_full: 0,
  };

  for (const bullet of bullets) {
    const text = bullet.text.replace(/\s+/g, " ").trim();
    const cites = [...new Set(bullet.cites.map((c) => c.trim()))].filter((c) => byId.has(c));
    if (cites.length === 0) {
      dropped.no_valid_citation += 1;
      continue;
    }
    if (text.length > MAX_BULLET_CHARS) {
      dropped.too_long += 1;
      continue;
    }
    const supported = new Set(cites.flatMap((c) => numbersIn(byId.get(c)!.text)));
    if (numbersIn(text).some((n) => !supported.has(n))) {
      dropped.unsupported_number += 1;
      continue;
    }
    if (kept.filter((b) => b.section === bullet.section).length >= MAX_PER_SECTION) {
      dropped.section_full += 1;
      continue;
    }
    kept.push({ section: bullet.section, text, cites });
  }
  return { bullets: kept, dropped };
}
