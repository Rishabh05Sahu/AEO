export { createCompetitorSchema, updateCompetitorSchema } from "./competitor.schema";
export { createCompetitor, deleteCompetitor, listCompetitors, updateCompetitor } from "./competitor.service";
export { dispatchDuePageChecks } from "./monitoring/dispatch-page-checks";
export { getCompetitorChange, listCompetitorChanges } from "./monitoring/page-changes.service";
export {
  checkPageJob,
  WATCHED_PAGE_KIND_LABELS,
  WATCHED_PAGE_KINDS,
  type CheckPageOutput,
  type WatchedPageKind,
} from "./monitoring/watched-page.schema";
export {
  addWatchedPage,
  isCompetitorHost,
  listWatchedPages,
  MAX_WATCHED_PAGES,
  removeWatchedPage,
  requestPageCheck,
  setWatchedPageActive,
} from "./monitoring/watched-pages.service";
export { describePricingChange, diffPricing, type PricingDiffEntry } from "./pricing/diff-pricing";
export { parsePrice, type ParsedPrice, type PriceKind } from "./pricing/parse-price";
export { getCompetitorPricing, requestPricingExtraction } from "./pricing/pricing.service";
export { getCompetitorSuggestions, requestCompetitorDiscovery } from "./discovery/discovery.service";
export { dismissSuggestedCompetitor, trackSuggestedCompetitor } from "./discovery/suggestion-decisions.service";
export { entityKey } from "./discovery/verify-entities";
export { getCompetitorFacts, requestFactExtraction } from "./facts/facts.service";
export { buildIntegrationMatrix, type IntegrationMatrix } from "./facts/integration-matrix";
export { diffFacts, factKey, type FactDiffEntry } from "./facts/verify-facts";
export { getFeatureMatrix, requestFeatureComparison } from "./features-matrix/feature-matrix.service";
export { FEATURE_SIMILARITY_THRESHOLD, groupFeatures } from "./features-matrix/group-features";
export { getBattlecard, requestBattlecard } from "./battlecards/battlecard.service";
export { numbersIn, verifyBattlecard } from "./battlecards/verify-battlecard";
