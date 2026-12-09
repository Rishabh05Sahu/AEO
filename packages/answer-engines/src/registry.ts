import { FixtureAdCreativeWriter } from "./fixture/fixture-ad-creative";
import { FixtureSalesAssistant } from "./fixture/fixture-sales-assistant";
import { GeminiSalesAssistant } from "./gemini/gemini-sales-assistant";
import type { SalesAssistant } from "./sales-assistant/types";
import { GeminiAdCreativeWriter } from "./gemini/gemini-ad-creative";
import type { AdCreativeWriter } from "./ad-creative/types";
import { FixtureAdapter } from "./fixture/fixture-adapter";
import { FixtureBattlecardWriter } from "./fixture/fixture-battlecard";
import { FixtureContentWriter } from "./fixture/fixture-content";
import { FixtureAnalyst } from "./fixture/fixture-analyst";
import { FixtureCellWriter } from "./fixture/fixture-cells";
import { FixtureClaimChecker } from "./fixture/fixture-claims";
import { FixtureEmbedder } from "./fixture/fixture-embedder";
import { FixtureEntityExtractor } from "./fixture/fixture-entities";
import { FixtureFactExtractor } from "./fixture/fixture-facts";
import { FixturePricingExtractor } from "./fixture/fixture-pricing";
import { FixtureSentimentAnalyzer } from "./fixture/fixture-sentiment";
import { FixtureSuggester } from "./fixture/fixture-suggester";
import { GeminiAdapter } from "./gemini/gemini-adapter";
import { GeminiBattlecardWriter } from "./gemini/gemini-battlecard";
import { GeminiContentWriter } from "./gemini/gemini-content";
import { GeminiAnalyst } from "./gemini/gemini-analyst";
import { GeminiCellWriter } from "./gemini/gemini-cells";
import { GeminiClaimChecker } from "./gemini/gemini-claims";
import { GeminiEmbedder } from "./gemini/gemini-embedder";
import { GeminiEntityExtractor } from "./gemini/gemini-entities";
import { GeminiFactExtractor } from "./gemini/gemini-facts";
import { GeminiPricingExtractor } from "./gemini/gemini-pricing";
import { GeminiSentimentAnalyzer } from "./gemini/gemini-sentiment";
import { GeminiSuggester } from "./gemini/gemini-suggester";
import { ClaudeAdapter } from "./anthropic/anthropic-adapter";
import { OpenAiAdapter } from "./openai/openai-adapter";
import { PerplexityAdapter } from "./perplexity/perplexity-adapter";
import type { BattlecardWriter } from "./battlecards/types";
import type { ContentWriter } from "./content/types";
import type { AnalystModel } from "./analyst/types";
import type { CellWriter } from "./cells/cells";
import type { ClaimChecker } from "./claims/types";
import type { TextEmbedder } from "./embeddings/types";
import type { EntityExtractor } from "./entities/types";
import type { PageFactExtractor } from "./facts/types";
import type { PricingExtractor } from "./pricing/types";
import type { SentimentAnalyzer } from "./sentiment/types";
import type { PromptSuggester } from "./suggestions/types";
import type { AnswerEngineAdapter, EngineCapabilities } from "./types";

/** Cheaper search-capable model by default; override with OPENAI_MONITOR_MODEL. */
const DEFAULT_OPENAI_MODEL = "gpt-5.4-mini";
/** Fast, inexpensive and available on the free tier; override with GEMINI_MONITOR_MODEL. */
const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
/** Claude with web search; override with CLAUDE_MONITOR_MODEL. */
const DEFAULT_CLAUDE_MODEL = "claude-opus-5-5";
/** Perplexity's search-grounded model; override with PERPLEXITY_MONITOR_MODEL. */
const DEFAULT_PERPLEXITY_MODEL = "sonar";

let override: Map<string, AnswerEngineAdapter> | undefined;

/**
 * ANSWER_ENGINES (comma-separated, e.g. "fixture" or "openai,gemini") keeps only the listed
 * engines even when others have credentials: tests that must never call a paid API, or an
 * operator turning an engine off. Unset means every configured engine.
 */
export function restrictTo(engines: Map<string, AnswerEngineAdapter>, allowlist: string | undefined) {
  if (!allowlist?.trim()) return engines;
  const allowed = new Set(allowlist.split(",").map((name) => name.trim()));
  return new Map([...engines].filter(([name]) => allowed.has(name)));
}

/** Test hook: replace the configured adapters (e.g. with a FixtureAdapter). */
export function setAnswerEngineOverride(adapters: AnswerEngineAdapter[] | undefined): void {
  override = adapters ? new Map(adapters.map((adapter) => [adapter.capabilities.engine, adapter])) : undefined;
}

/**
 * Engines that can actually run, based on configured credentials. An engine without credentials
 * is simply absent: the product never pretends to monitor an engine it cannot reach.
 */
export function getConfiguredEngines(): Map<string, AnswerEngineAdapter> {
  if (override) return override;
  const engines = new Map<string, AnswerEngineAdapter>();
  const apiKey = process.env.OPENAI_API_KEY;
  if (apiKey) {
    const model = process.env.OPENAI_MONITOR_MODEL || DEFAULT_OPENAI_MODEL;
    engines.set("openai", new OpenAiAdapter({ apiKey, model }));
  }
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey) {
    const model = process.env.GEMINI_MONITOR_MODEL || DEFAULT_GEMINI_MODEL;
    engines.set("gemini", new GeminiAdapter({ apiKey: googleKey, model }));
  }
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (anthropicKey) {
    const model = process.env.CLAUDE_MONITOR_MODEL || DEFAULT_CLAUDE_MODEL;
    engines.set("anthropic", new ClaudeAdapter({ apiKey: anthropicKey, model }));
  }
  const perplexityKey = process.env.PERPLEXITY_API_KEY;
  if (perplexityKey) {
    const model = process.env.PERPLEXITY_MONITOR_MODEL || DEFAULT_PERPLEXITY_MODEL;
    engines.set("perplexity", new PerplexityAdapter({ apiKey: perplexityKey, model }));
  }
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") engines.set("fixture", new FixtureAdapter());
  return restrictTo(engines, process.env.ANSWER_ENGINES);
}

export function getEngineCapabilities(): EngineCapabilities[] {
  return [...getConfiguredEngines().values()].map((adapter) => adapter.capabilities);
}

let suggesterOverride: PromptSuggester | null | undefined;

/** Test hook: replace the prompt suggester (null = none configured). */
export function setPromptSuggesterOverride(suggester: PromptSuggester | null | undefined): void {
  suggesterOverride = suggester;
}

/**
 * The model used to suggest prompts, or null when none is configured. Gemini needs no search
 * grounding for this, so it is used whenever its key is set.
 */
export function getPromptSuggester(): PromptSuggester | null {
  if (suggesterOverride !== undefined) return suggesterOverride;
  // Test mode: deterministic, labelled synthetic suggestions instead of a paid model call.
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureSuggester();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey) {
    return new GeminiSuggester({ apiKey: googleKey, model: process.env.GEMINI_SUGGEST_MODEL || DEFAULT_GEMINI_MODEL });
  }
  return null;
}

let sentimentOverride: SentimentAnalyzer | null | undefined;

/** Test hook: replace the sentiment analyzer (null = none configured). */
export function setSentimentAnalyzerOverride(analyzer: SentimentAnalyzer | null | undefined): void {
  sentimentOverride = analyzer;
}

/** The model that classifies answer sentiment, or null when none is configured. */
export function getSentimentAnalyzer(): SentimentAnalyzer | null {
  if (sentimentOverride !== undefined) return sentimentOverride;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureSentimentAnalyzer();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey) {
    const model = process.env.GEMINI_SENTIMENT_MODEL || DEFAULT_GEMINI_MODEL;
    return new GeminiSentimentAnalyzer({ apiKey: googleKey, model });
  }
  return null;
}

/** Verified live 2026-12-01; override with GEMINI_EMBEDDING_MODEL. */
const DEFAULT_GEMINI_EMBEDDING_MODEL = "gemini-embedding-001";
const GEMINI_EMBEDDING_DIMENSIONS = 768;

let embedderOverride: TextEmbedder | null | undefined;

/** Test hook: replace the text embedder (null = none configured). */
export function setTextEmbedderOverride(embedder: TextEmbedder | null | undefined): void {
  embedderOverride = embedder;
}

/** The model that embeds prompts for topic grouping, or null when none is configured. */
export function getTextEmbedder(): TextEmbedder | null {
  if (embedderOverride !== undefined) return embedderOverride;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureEmbedder();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey) {
    const model = process.env.GEMINI_EMBEDDING_MODEL || DEFAULT_GEMINI_EMBEDDING_MODEL;
    return new GeminiEmbedder({ apiKey: googleKey, model, dimensions: GEMINI_EMBEDDING_DIMENSIONS });
  }
  return null;
}

let pricingOverride: PricingExtractor | null | undefined;

/** Test hook: replace the pricing extractor (null = none configured). */
export function setPricingExtractorOverride(extractor: PricingExtractor | null | undefined): void {
  pricingOverride = extractor;
}

/** The model that finds plans on competitor pricing pages, or null when none is configured. */
export function getPricingExtractor(): PricingExtractor | null {
  if (pricingOverride !== undefined) return pricingOverride;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixturePricingExtractor();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey) {
    const model = process.env.GEMINI_PRICING_MODEL || DEFAULT_GEMINI_MODEL;
    return new GeminiPricingExtractor({ apiKey: googleKey, model });
  }
  return null;
}

let entityOverride: EntityExtractor | null | undefined;

/** Test hook: replace the entity extractor (null = none configured). */
export function setEntityExtractorOverride(extractor: EntityExtractor | null | undefined): void {
  entityOverride = extractor;
}

/** The model that lists companies named in answers, or null when none is configured. */
export function getEntityExtractor(): EntityExtractor | null {
  if (entityOverride !== undefined) return entityOverride;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureEntityExtractor();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey) {
    const model = process.env.GEMINI_ENTITY_MODEL || DEFAULT_GEMINI_MODEL;
    return new GeminiEntityExtractor({ apiKey: googleKey, model });
  }
  return null;
}

let factOverride: PageFactExtractor | null | undefined;

/** Test hook: replace the feature/integration extractor (null = none configured). */
export function setFactExtractorOverride(extractor: PageFactExtractor | null | undefined): void {
  factOverride = extractor;
}

/** The model that finds features and integrations on competitor pages, or null when none is configured. */
export function getFactExtractor(): PageFactExtractor | null {
  if (factOverride !== undefined) return factOverride;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureFactExtractor();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey) {
    const model = process.env.GEMINI_FACTS_MODEL || DEFAULT_GEMINI_MODEL;
    return new GeminiFactExtractor({ apiKey: googleKey, model });
  }
  return null;
}

let battlecardOverride: BattlecardWriter | null | undefined;

/** Test hook: replace the battlecard writer (null = none configured). */
export function setBattlecardWriterOverride(writer: BattlecardWriter | null | undefined): void {
  battlecardOverride = writer;
}

/** The model that writes battlecards from evidence packs, or null when none is configured. */
export function getBattlecardWriter(): BattlecardWriter | null {
  if (battlecardOverride !== undefined) return battlecardOverride;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureBattlecardWriter();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey) {
    const model = process.env.GEMINI_BATTLECARD_MODEL || DEFAULT_GEMINI_MODEL;
    return new GeminiBattlecardWriter({ apiKey: googleKey, model });
  }
  return null;
}

let claimOverride: ClaimChecker | null | undefined;

/** Test hook: replace the claim checker (null = none configured). */
export function setClaimCheckerOverride(checker: ClaimChecker | null | undefined): void {
  claimOverride = checker;
}

/** The model that checks answers against the brand's claims, or null when none is configured. */
export function getClaimChecker(): ClaimChecker | null {
  if (claimOverride !== undefined) return claimOverride;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureClaimChecker();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey) {
    const model = process.env.GEMINI_CLAIMS_MODEL || DEFAULT_GEMINI_MODEL;
    return new GeminiClaimChecker({ apiKey: googleKey, model });
  }
  return null;
}

let contentOverride: ContentWriter | null | undefined;

/** Test hook: replace the content writer (null = none configured). */
export function setContentWriterOverride(writer: ContentWriter | null | undefined): void {
  contentOverride = writer;
}

/** The model that drafts pages from briefs and evidence, or null when none is configured. */
export function getContentWriter(): ContentWriter | null {
  if (contentOverride !== undefined) return contentOverride;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureContentWriter();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey) {
    const model = process.env.GEMINI_CONTENT_MODEL || DEFAULT_GEMINI_MODEL;
    return new GeminiContentWriter({ apiKey: googleKey, model });
  }
  return null;
}

let analystOverride: AnalystModel | null | undefined;

/** Test hook: replace the analyst model (null = none configured). */
export function setAnalystOverride(model: AnalystModel | null | undefined): void {
  analystOverride = model;
}

/** The model behind the AI Marketing Analyst, or null when none is configured. */
export function getAnalyst(): AnalystModel | null {
  if (analystOverride !== undefined) return analystOverride;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureAnalyst();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey)
    return new GeminiAnalyst({ apiKey: googleKey, model: process.env.GEMINI_ANALYST_MODEL || DEFAULT_GEMINI_MODEL });
  return null;
}

let cellOverride: CellWriter | null | undefined;

/** Test hook: replace the sheet cell writer (null = none configured). */
export function setCellWriterOverride(writer: CellWriter | null | undefined): void {
  cellOverride = writer;
}

/** The model behind AI columns in sheets, or null when none is configured. */
export function getCellWriter(): CellWriter | null {
  if (cellOverride !== undefined) return cellOverride;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureCellWriter();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey)
    return new GeminiCellWriter({ apiKey: googleKey, model: process.env.GEMINI_CELLS_MODEL || DEFAULT_GEMINI_MODEL });
  return null;
}

let adCreativeOverride: AdCreativeWriter | null | undefined;

/** Test hook: replace the ad creative writer (null = none configured). */
export function setAdCreativeWriterOverride(writer: AdCreativeWriter | null | undefined): void {
  adCreativeOverride = writer;
}

/** The model that drafts ad copy from briefs and evidence, or null when none is configured. */
export function getAdCreativeWriter(): AdCreativeWriter | null {
  if (adCreativeOverride !== undefined) return adCreativeOverride;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureAdCreativeWriter();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey)
    return new GeminiAdCreativeWriter({
      apiKey: googleKey,
      model: process.env.GEMINI_ADS_MODEL || DEFAULT_GEMINI_MODEL,
    });
  return null;
}

let salesAssistantOverride: SalesAssistant | null | undefined;

/** Test hook: replace the website sales assistant (null = none configured). */
export function setSalesAssistantOverride(assistant: SalesAssistant | null | undefined): void {
  salesAssistantOverride = assistant;
}

/** The model that answers website visitors from the brand's facts, or null when none is configured. */
export function getSalesAssistant(): SalesAssistant | null {
  if (salesAssistantOverride !== undefined) return salesAssistantOverride;
  if (process.env.ANSWER_ENGINE_FIXTURES === "1") return new FixtureSalesAssistant();
  const googleKey = process.env.GOOGLE_API_KEY;
  if (googleKey)
    return new GeminiSalesAssistant({
      apiKey: googleKey,
      model: process.env.GEMINI_ASSISTANT_MODEL || DEFAULT_GEMINI_MODEL,
    });
  return null;
}
