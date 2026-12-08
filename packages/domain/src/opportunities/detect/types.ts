/** Bump when a detector's rule, threshold or score formula changes; stored with every opportunity. */
export const DETECTOR_VERSION = "detectors-v1";

export const OPPORTUNITY_TYPES = [
  "visibility_decline",
  "competitor_gain",
  "citation_loss",
  "publisher",
  "high_intent_prompt",
  "missing_comparison",
  "content_gap",
  "fact_issue",
  "stale_claim",
  "crawler_blocked",
] as const;
export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export const METRIC_KINDS = [
  "brand_mention_rate",
  "prompt_mention_rate",
  "competitor_mention_rate",
  "domain_citation_rate",
] as const;
export type MetricKind = (typeof METRIC_KINDS)[number];

export interface MetricDefinition {
  kind: MetricKind;
  promptId?: string;
  competitorId?: string;
  domain?: string;
}

export interface EvidenceLink {
  label: string;
  /** Relative to the organization ("brands/<id>/…") or an external URL. */
  link: string | null;
}

export interface Candidate {
  type: OpportunityType;
  key: string;
  title: string;
  reason: string;
  suggestion: string;
  score: number;
  evidence: EvidenceLink[];
  metric: MetricDefinition | null;
}

/** What the visibility detectors read: stored answers with their prompt, mentions and citations. */
export interface AnswerFacts {
  id: string;
  promptId: string;
  collectedAt: Date;
  /** competitorId null = the brand. */
  mentions: { competitorId: string | null; position: number }[];
  citations: { domain: string; owner: "brand" | "competitor" | "other" }[];
}

export const clampScore = (value: number) => Math.max(0, Math.min(100, Math.round(value)));
export const pct = (rate: number) => `${Math.round(rate * 100)}%`;
