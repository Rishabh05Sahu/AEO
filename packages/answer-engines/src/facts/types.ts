import type { RawAnswer } from "../types";

/** Bump when the instruction or schema changes. */
export const FACT_EXTRACTOR_VERSION = "facts-v1";

export const FACT_KINDS = ["feature", "integration"] as const;
export type FactKind = (typeof FACT_KINDS)[number];

export interface FactRequest {
  competitorName: string;
  /** The page's readable text, one line per entry; the model cites 1-based line numbers. */
  lines: string[];
}

/**
 * A fact cited by line. For a feature the line itself is the fact; for an integration `name` is
 * the integrated product, which must appear in the line.
 */
export interface CitedFact {
  kind: FactKind;
  line: number;
  name: string;
}

export interface ParsedFacts {
  facts: CitedFact[];
  usage: { inputTokens: number | null; outputTokens: number | null };
}

/** Finds product capabilities and integrations on a competitor page. */
export interface PageFactExtractor {
  readonly engine: string;
  readonly label: string;
  extract(request: FactRequest, signal?: AbortSignal): Promise<RawAnswer>;
  parse(raw: RawAnswer): ParsedFacts;
}
