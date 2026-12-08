import type { RawAnswer } from "../types";

/** How an answer portrays a company. Model-estimated, never presented as measured fact. */
export const SENTIMENT_LABELS = ["positive", "neutral", "negative", "mixed"] as const;
export type SentimentLabel = (typeof SENTIMENT_LABELS)[number];

/** Bump when the instruction or schema changes, so results from different versions are distinguishable. */
export const SENTIMENT_CLASSIFIER_VERSION = "sentiment-v3";

export interface SentimentEntity {
  /** Opaque reference echoed back by the model, e.g. "E1". */
  ref: string;
  name: string;
  aliases: string[];
}

export interface SentimentRequest {
  answerText: string;
  /** Only companies the answer actually mentions. */
  entities: SentimentEntity[];
}

export interface EntitySentiment {
  ref: string;
  label: SentimentLabel;
  /** Short phrases describing the company, meant to be copied verbatim from the answer. */
  descriptors: string[];
  /** 1-based numbers of the answer segments (see segmentAnswer) the label is based on. */
  evidence: number[];
}

export interface ParsedSentiment {
  results: EntitySentiment[];
  usage: { inputTokens: number | null; outputTokens: number | null };
}

/** Classifies how an answer portrays each mentioned company. Raw responses are kept like answers. */
export interface SentimentAnalyzer {
  readonly engine: string;
  readonly label: string;
  analyze(request: SentimentRequest, signal?: AbortSignal): Promise<RawAnswer>;
  parse(raw: RawAnswer): ParsedSentiment;
}
