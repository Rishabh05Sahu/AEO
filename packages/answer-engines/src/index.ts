export { AnswerEngineError, type AnswerEngineErrorKind } from "./errors";
export { FixtureAdapter, type FixtureAnswer, type FixtureResponder } from "./fixture/fixture-adapter";
export { unitVector, type TextEmbedder } from "./embeddings/types";
export { FixtureBattlecardWriter, type FixtureBattlecardResponder } from "./fixture/fixture-battlecard";
export { FixtureContentWriter, type FixtureContentResponder } from "./fixture/fixture-content";
export { FixtureAnalyst, type FixtureAnalystScript } from "./fixture/fixture-analyst";
export { FixtureCellWriter, type FixtureCellResponder } from "./fixture/fixture-cells";
export { FixtureClaimChecker, type FixtureClaimResponder } from "./fixture/fixture-claims";
export { FixtureEmbedder } from "./fixture/fixture-embedder";
export { FixtureEntityExtractor, type FixtureEntityResponder } from "./fixture/fixture-entities";
export { FixtureFactExtractor, type FixtureFactResponder } from "./fixture/fixture-facts";
export { FixturePricingExtractor, type FixturePricingResponder } from "./fixture/fixture-pricing";
export { FixtureSentimentAnalyzer, type FixtureSentimentResponder } from "./fixture/fixture-sentiment";
export { FixtureSuggester, type FixtureSuggestionResponder } from "./fixture/fixture-suggester";
export { GeminiAdapter } from "./gemini/gemini-adapter";
export { GeminiBattlecardWriter } from "./gemini/gemini-battlecard";
export { GeminiContentWriter } from "./gemini/gemini-content";
export { GeminiAnalyst } from "./gemini/gemini-analyst";
export { GeminiCellWriter } from "./gemini/gemini-cells";
export { GeminiClaimChecker } from "./gemini/gemini-claims";
export { GeminiEmbedder } from "./gemini/gemini-embedder";
export { GeminiEntityExtractor } from "./gemini/gemini-entities";
export { GeminiFactExtractor } from "./gemini/gemini-facts";
export { GeminiPricingExtractor } from "./gemini/gemini-pricing";
export { GeminiSentimentAnalyzer } from "./gemini/gemini-sentiment";
export { GeminiSuggester } from "./gemini/gemini-suggester";
export { OpenAiAdapter } from "./openai/openai-adapter";
export { ClaudeAdapter } from "./anthropic/anthropic-adapter";
export { normalizeClaudeResponse } from "./anthropic/normalize";
export { normalizePerplexityResponse, PerplexityAdapter } from "./perplexity/perplexity-adapter";
export {
  getConfiguredEngines,
  getEngineCapabilities,
  getAdCreativeWriter,
  getSalesAssistant,
  getBattlecardWriter,
  getAnalyst,
  getCellWriter,
  getContentWriter,
  getClaimChecker,
  getEntityExtractor,
  getFactExtractor,
  getPricingExtractor,
  getPromptSuggester,
  getSentimentAnalyzer,
  getTextEmbedder,
  setAnswerEngineOverride,
  setAdCreativeWriterOverride,
  setSalesAssistantOverride,
  setBattlecardWriterOverride,
  setAnalystOverride,
  setCellWriterOverride,
  setContentWriterOverride,
  setClaimCheckerOverride,
  setEntityExtractorOverride,
  setFactExtractorOverride,
  setPricingExtractorOverride,
  setPromptSuggesterOverride,
  setSentimentAnalyzerOverride,
  setTextEmbedderOverride,
} from "./registry";
export { buildBattlecardInstruction, parseBattlecard } from "./battlecards/instruction";
export {
  BATTLECARD_SECTIONS,
  BATTLECARD_WRITER_VERSION,
  type BattlecardRequest,
  type BattlecardSection,
  type BattlecardWriter,
  type DraftBullet,
  type EvidenceItem,
  type ParsedBattlecard,
} from "./battlecards/types";
export {
  buildComposeInstruction,
  buildPlanInstruction,
  parseComposition,
  parsePlan,
  renderResults,
} from "./analyst/instruction";
export {
  ANALYST_VERSION,
  type AnalystModel,
  type AnalystToolSpec,
  type AnalystTurn,
  type ComposeRequest,
  type Composition,
  type PlannedCall,
  type PlanRequest,
  type ToolResult,
} from "./analyst/types";
export {
  buildCellInstruction,
  CELL_WRITER_VERSION,
  MAX_CELL_CHARS,
  parseCell,
  type CellRequest,
  type CellWriter,
} from "./cells/cells";
export { buildContentInstruction, parseContent } from "./content/instruction";
export {
  CONTENT_BLOCK_TYPES,
  CONTENT_TYPES,
  CONTENT_WRITER_VERSION,
  type ContentBlock,
  type ContentBlockType,
  type ContentRequest,
  type ContentType,
  type ContentWriter,
  type ParsedContent,
} from "./content/types";
export { buildClaimInstruction, parseClaimCheck } from "./claims/instruction";
export {
  CLAIM_CHECKER_VERSION,
  CLAIM_VERDICTS,
  type ClaimChecker,
  type ClaimCheckRequest,
  type ClaimJudgement,
  type ClaimVerdict,
  type ParsedClaimCheck,
} from "./claims/types";
export { buildEntityInstruction, parseEntities } from "./entities/instruction";
export { buildFactInstruction, parseFacts } from "./facts/instruction";
export {
  FACT_EXTRACTOR_VERSION,
  FACT_KINDS,
  type CitedFact,
  type FactKind,
  type FactRequest,
  type PageFactExtractor,
  type ParsedFacts,
} from "./facts/types";
export {
  ENTITY_EXTRACTOR_VERSION,
  type EntityExtractor,
  type EntityRequest,
  type FoundEntity,
  type ParsedEntities,
} from "./entities/types";
export { buildPricingInstruction, MAX_PRICING_LINES, parsePricingPlans } from "./pricing/instruction";
export {
  PRICING_EXTRACTOR_VERSION,
  type CitedPlan,
  type ParsedPricing,
  type PricingExtractor,
  type PricingRequest,
} from "./pricing/types";
export { buildSentimentInstruction, MAX_EVIDENCE_SEGMENTS, parseSentimentResults } from "./sentiment/instruction";
export { MAX_ANALYZED_CHARS, segmentAnswer, squashText } from "./sentiment/segments";
export {
  SENTIMENT_CLASSIFIER_VERSION,
  SENTIMENT_LABELS,
  type EntitySentiment,
  type ParsedSentiment,
  type SentimentAnalyzer,
  type SentimentEntity,
  type SentimentLabel,
  type SentimentRequest,
} from "./sentiment/types";
export { buildSuggestionInstruction, parseProposedPrompts } from "./suggestions/instruction";
export {
  PROMPT_INTENTS,
  type ParsedSuggestions,
  type PromptIntent,
  type PromptSuggester,
  type ProposedPrompt,
  type SuggestionRequest,
} from "./suggestions/types";
export type {
  AnswerEngineAdapter,
  CollectionMethod,
  EngineCapabilities,
  NormalizedAnswer,
  NormalizedCitation,
  PromptRunInput,
  RawAnswer,
} from "./types";
export { FixtureAdCreativeWriter, type FixtureAdCreativeResponder } from "./fixture/fixture-ad-creative";
export { GeminiAdCreativeWriter } from "./gemini/gemini-ad-creative";
export { buildAdCreativeInstruction, parseAdCreative } from "./ad-creative/instruction";
export {
  AD_CREATIVE_PLATFORMS,
  AD_CREATIVE_WRITER_VERSION,
  type AdCreativePlatform,
  type AdCreativeRequest,
  type AdCreativeWriter,
  type DraftAdVariant,
  type ParsedAdCreative,
} from "./ad-creative/types";
export { FixtureSalesAssistant, type FixtureAssistantResponder } from "./fixture/fixture-sales-assistant";
export { GeminiSalesAssistant } from "./gemini/gemini-sales-assistant";
export { buildSalesAssistantInstruction, parseSalesAssistantReply } from "./sales-assistant/instruction";
export {
  SALES_ASSISTANT_VERSION,
  type AssistantTurn,
  type ParsedAssistantReply,
  type SalesAssistant,
  type SalesAssistantRequest,
} from "./sales-assistant/types";
