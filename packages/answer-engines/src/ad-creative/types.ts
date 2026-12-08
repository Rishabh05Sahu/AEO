import type { EvidenceItem } from "../battlecards/types";
import type { RawAnswer } from "../types";

/** Bump when the instruction or schema changes. */
export const AD_CREATIVE_WRITER_VERSION = "ad-creative-v1";

export const AD_CREATIVE_PLATFORMS = ["meta", "google_rsa", "linkedin"] as const;
export type AdCreativePlatform = (typeof AD_CREATIVE_PLATFORMS)[number];

export interface AdCreativeRequest {
  brandName: string;
  platform: AdCreativePlatform;
  objective: string;
  audience: string;
  offer: string | null;
  tone: string | null;
  landingUrl: string | null;
  /** Facts the copy may state (code-built, numbered). */
  evidence: EvidenceItem[];
  /** Competitor ads to differentiate from; never to be copied. */
  competitorAds: { id: string; text: string }[];
  variants: number;
}

/**
 * One draft ad. Platforms use the fields differently: Google RSA uses headlines and descriptions;
 * Meta and LinkedIn use primaryText, the first headline and the first description.
 */
export interface DraftAdVariant {
  angle: string;
  primaryText: string;
  headlines: string[];
  descriptions: string[];
  cta: string;
  cites: string[];
}

export interface ParsedAdCreative {
  variants: DraftAdVariant[];
  usage: { inputTokens: number | null; outputTokens: number | null };
}

/** Drafts ad copy from a brief and an evidence pack. Output is a draft for a person to review. */
export interface AdCreativeWriter {
  readonly engine: string;
  readonly label: string;
  write(request: AdCreativeRequest, signal?: AbortSignal): Promise<RawAnswer>;
  parse(raw: RawAnswer): ParsedAdCreative;
}
