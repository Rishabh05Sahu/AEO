/**
 * Answer-engine adapter contract (ADR 0009, docs/api/provider-adapters.md).
 * Adapters return the provider payload untouched (RawAnswer) and normalize only what the
 * provider legitimately exposes. Collection method is always explicit.
 */

export type CollectionMethod =
  "api_model" | "api_search_grounded" | "licensed_panel" | "customer_supplied" | "browser_capture" | "fixture";

export interface EngineCapabilities {
  engine: string;
  label: string;
  collectionMethod: CollectionMethod;
  supportsCitations: boolean;
  supportsLocation: boolean;
  /** Human-readable caveat shown next to results from this engine. */
  provenanceNote: string;
}

export interface PromptRunInput {
  prompt: string;
  /** ISO 3166-1 alpha-2 country for approximate user location. */
  country: string;
}

export interface RawAnswer {
  engine: string;
  model: string;
  collectionMethod: CollectionMethod;
  providerResponseId: string | null;
  collectedAt: Date;
  /** Exact provider response body; stored in object storage. */
  payload: string;
}

export interface NormalizedCitation {
  url: string;
  title: string | null;
  /** true when cited inline in the answer text; false when only listed as a consulted source. */
  inline: boolean;
}

export interface NormalizedAnswer {
  text: string;
  citations: NormalizedCitation[];
  searchQueries: string[];
  usage: { inputTokens: number | null; outputTokens: number | null; toolCalls: number };
}

export interface AnswerEngineAdapter {
  readonly capabilities: EngineCapabilities;
  runPrompt(input: PromptRunInput, signal?: AbortSignal): Promise<RawAnswer>;
  normalize(raw: RawAnswer): NormalizedAnswer;
}
