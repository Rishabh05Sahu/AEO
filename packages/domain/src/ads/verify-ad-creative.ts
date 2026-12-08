import type { AdCreativePlatform, DraftAdVariant, EvidenceItem } from "@acknowleg/answer-engines";
import { numbersIn } from "../competitors/battlecards/verify-battlecard";

/** Hard limits drop text; soft limits only warn (the platform truncates in some placements). */
export const LIMITS = {
  google_rsa: {
    headline: 30,
    description: 90,
    minHeadlines: 3,
    maxHeadlines: 15,
    minDescriptions: 2,
    maxDescriptions: 4,
  },
  meta: { primaryHard: 2200, primarySoft: 125, headline: 40, description: 30 },
  linkedin: {
    primaryHard: 600,
    primarySoft: 150,
    headlineHard: 200,
    headlineSoft: 70,
    descriptionHard: 300,
    descriptionSoft: 100,
  },
} as const;

export const CTAS: Record<Exclude<AdCreativePlatform, "google_rsa">, readonly string[]> = {
  meta: [
    "LEARN_MORE",
    "SHOP_NOW",
    "SIGN_UP",
    "GET_OFFER",
    "BOOK_NOW",
    "CONTACT_US",
    "DOWNLOAD",
    "SUBSCRIBE",
    "GET_QUOTE",
    "APPLY_NOW",
  ],
  linkedin: ["LEARN_MORE", "SIGN_UP", "REGISTER", "DOWNLOAD", "REQUEST_DEMO", "SUBSCRIBE", "APPLY"],
};

/** Copying is a run of this many words in a row shared with a competitor ad. */
const COPY_RUN_WORDS = 6;
const MAX_VARIANTS = 10;

export type AdFlagKind = "unsupported_number" | "policy_risk" | "personal_attribute" | "long_text" | "cta_replaced";
export interface AdFlag {
  kind: AdFlagKind;
  message: string;
}

export type CreativeDropReason = "over_limit" | "missing_fields" | "copies_competitor" | "duplicate" | "too_many";

export type CreativeFields =
  | { platform: "google_rsa"; headlines: string[]; descriptions: string[] }
  | { platform: "meta" | "linkedin"; primaryText: string; headline: string; description: string | null };

export interface VerifiedVariant {
  angle: string;
  fields: CreativeFields;
  cta: string | null;
  cites: string[];
  flags: AdFlag[];
}

const POLICY_RISK =
  /(?<!\p{L})(guarantee[ds]?|#\s?1|number one|best|cheapest|risk[- ]free|100\s?%|no\.?\s?1|miracle|instant results?)(?!\p{L})/giu;
const PERSONAL =
  /(?<!\p{L})(are you|do you suffer|your (?:debt|weight|age|diabetes|depression|religion|credit score))(?!\p{L})/giu;

const clean = (text: string) => text.replace(/\s+/g, " ").trim();
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

/** True when the texts share a run of COPY_RUN_WORDS consecutive words. */
export function sharesRun(a: string, b: string, run = COPY_RUN_WORDS): boolean {
  const wa = words(a);
  const grams = new Set<string>();
  for (let i = 0; i + run <= wa.length; i++) grams.add(wa.slice(i, i + run).join(" "));
  const wb = words(b);
  for (let i = 0; i + run <= wb.length; i++) if (grams.has(wb.slice(i, i + run).join(" "))) return true;
  return false;
}

/**
 * Keeps variants that fit the platform's hard limits, have the required fields and do not copy a
 * competitor ad. Google RSA lines over the limit are removed one by one; a variant left under the
 * minimum is dropped. Unsupported numbers, risky wording and long text are flagged for a person,
 * never rewritten.
 */
export function verifyAdCreative(
  platform: AdCreativePlatform,
  evidence: EvidenceItem[],
  competitorTexts: string[],
  drafts: DraftAdVariant[],
): { variants: VerifiedVariant[]; dropped: Record<CreativeDropReason, number>; linesRemoved: number } {
  const byId = new Map(evidence.map((item) => [item.id, item]));
  const dropped: Record<CreativeDropReason, number> = {
    over_limit: 0,
    missing_fields: 0,
    copies_competitor: 0,
    duplicate: 0,
    too_many: 0,
  };
  let linesRemoved = 0;
  const kept: VerifiedVariant[] = [];
  const seen = new Set<string>();

  for (const draft of drafts) {
    const cites = [...new Set(draft.cites.map((c) => c.trim()))].filter((c) => byId.has(c));
    const flags: AdFlag[] = [];
    let fields: CreativeFields;
    let cta: string | null = null;

    if (platform === "google_rsa") {
      const limit = LIMITS.google_rsa;
      const unique = (lines: string[], max: number) => {
        const out: string[] = [];
        for (const line of lines.map(clean).filter(Boolean)) {
          if (line.length > max) {
            linesRemoved += 1;
            continue;
          }
          if (!out.some((o) => o.toLowerCase() === line.toLowerCase())) out.push(line);
        }
        return out;
      };
      const headlines = unique(draft.headlines, limit.headline).slice(0, limit.maxHeadlines);
      const descriptions = unique(draft.descriptions, limit.description).slice(0, limit.maxDescriptions);
      if (headlines.length < limit.minHeadlines || descriptions.length < limit.minDescriptions) {
        dropped[draft.headlines.length >= limit.minHeadlines ? "over_limit" : "missing_fields"] += 1;
        continue;
      }
      fields = { platform, headlines, descriptions };
    } else {
      const primaryText = clean(draft.primaryText);
      const headline = clean(draft.headlines[0] ?? "");
      const description = clean(draft.descriptions[0] ?? "") || null;
      if (!primaryText || !headline) {
        dropped.missing_fields += 1;
        continue;
      }
      if (platform === "meta") {
        const limit = LIMITS.meta;
        if (
          primaryText.length > limit.primaryHard ||
          headline.length > limit.headline ||
          (description?.length ?? 0) > limit.description
        ) {
          dropped.over_limit += 1;
          continue;
        }
        if (primaryText.length > limit.primarySoft)
          flags.push({
            kind: "long_text",
            message: `Primary text is ${primaryText.length} characters; Meta shows about ${limit.primarySoft} before “See more”`,
          });
      } else {
        const limit = LIMITS.linkedin;
        if (
          primaryText.length > limit.primaryHard ||
          headline.length > limit.headlineHard ||
          (description?.length ?? 0) > limit.descriptionHard
        ) {
          dropped.over_limit += 1;
          continue;
        }
        if (primaryText.length > limit.primarySoft)
          flags.push({
            kind: "long_text",
            message: `Intro text is ${primaryText.length} characters; LinkedIn shows about ${limit.primarySoft} before “…see more”`,
          });
        if (headline.length > limit.headlineSoft)
          flags.push({
            kind: "long_text",
            message: `Headline is ${headline.length} characters; LinkedIn may cut it after ${limit.headlineSoft}`,
          });
      }
      const allowed = CTAS[platform];
      const requested = draft.cta.trim().toUpperCase().replace(/\s+/g, "_");
      cta = allowed.includes(requested) ? requested : "LEARN_MORE";
      if (!allowed.includes(requested))
        flags.push({
          kind: "cta_replaced",
          message: `“${draft.cta.slice(0, 30) || "none"}” is not a ${platform === "meta" ? "Meta" : "LinkedIn"} button; using Learn more`,
        });
      fields = { platform, primaryText, headline, description };
    }

    const texts =
      fields.platform === "google_rsa"
        ? [...fields.headlines, ...fields.descriptions]
        : [fields.primaryText, fields.headline, ...(fields.description ? [fields.description] : [])];
    const all = texts.join(" \n ");

    if (competitorTexts.some((competitor) => texts.some((t) => sharesRun(t, competitor)))) {
      dropped.copies_competitor += 1;
      continue;
    }
    const key = all.toLowerCase();
    if (seen.has(key)) {
      dropped.duplicate += 1;
      continue;
    }
    if (kept.length >= MAX_VARIANTS) {
      dropped.too_many += 1;
      continue;
    }
    seen.add(key);

    const supported = new Set(cites.flatMap((c) => numbersIn(byId.get(c)!.text)));
    const unsupported = [...new Set(numbersIn(all).filter((n) => !supported.has(n)))];
    if (unsupported.length)
      flags.push({ kind: "unsupported_number", message: `Not in the cited evidence: ${unsupported.join(", ")}` });
    const risky = [...new Set([...all.matchAll(POLICY_RISK)].map((m) => m[0].toLowerCase()))];
    if (risky.length)
      flags.push({
        kind: "policy_risk",
        message: `Ad platforms often reject unproven claims: ${risky.map((r) => `“${r}”`).join(", ")}`,
      });
    const personal = [...new Set([...all.matchAll(PERSONAL)].map((m) => m[0].toLowerCase()))];
    if (personal.length)
      flags.push({
        kind: "personal_attribute",
        message: `May imply the reader's personal attributes: ${personal.map((p) => `“${p}”`).join(", ")}`,
      });

    kept.push({ angle: clean(draft.angle) || `Variant ${kept.length + 1}`, fields, cta, cites, flags });
  }
  return { variants: kept, dropped, linesRemoved };
}
