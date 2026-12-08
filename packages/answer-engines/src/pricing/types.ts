import type { RawAnswer } from "../types";

/** Bump when the instruction or schema changes, so extractions from different versions are distinguishable. */
export const PRICING_EXTRACTOR_VERSION = "pricing-v1";

export interface PricingRequest {
  competitorName: string;
  /** The page's readable text, one line per entry; the model cites 1-based line numbers. */
  lines: string[];
}

/** A plan as cited by the model: line numbers only, never free-text prices. */
export interface CitedPlan {
  /** Plan name as the model read it; must appear in the name line. */
  name: string;
  nameLine: number;
  /** Lines holding the plan's price, e.g. "$49/month" or "Contact sales". */
  priceLines: number[];
}

export interface ParsedPricing {
  plans: CitedPlan[];
  usage: { inputTokens: number | null; outputTokens: number | null };
}

/** Finds plans and their price lines on a pricing page. Raw responses are kept like answers. */
export interface PricingExtractor {
  readonly engine: string;
  readonly label: string;
  extract(request: PricingRequest, signal?: AbortSignal): Promise<RawAnswer>;
  parse(raw: RawAnswer): ParsedPricing;
}
