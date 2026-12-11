export { diffAnswers, type AnswerDiff, type ChangeKind } from "./change-detection";
export { describeChange, type ChangeDescription, type ChangeTone } from "./describe-change";
export { classifyCitations, extractMentions, type TrackedEntity } from "./extraction";
export { computeEngineVisibility, type EngineVisibility } from "./engine-metrics";
export { computeMarketVisibility, type MarketVisibility } from "./market-metrics";
export { computeVisibility, type VisibilityMetrics } from "./metrics";
export { computePromptVisibility, type PromptVisibility } from "./prompt-metrics";
export { computeTopicVisibility, type TopicVisibility } from "./topic-metrics";
export { dispatchDueSchedules } from "./dispatch-schedules";
export { runPromptJob } from "./run-prompt.job";
export { getSchedule, nextRunAfter, setSchedule, type ScheduleFrequency } from "./schedule.service";
export {
  getAnswerEvidence,
  getVisibilityOverview,
  listAvailableEngines,
  listRecentChanges,
  listRecentRuns,
  requestPromptRuns,
  type VisibilityOverview,
} from "./visibility.service";
export { analyzeSnapshotSentiment, type SentimentOutcome } from "./sentiment/analyze-sentiment";
export { sentimentBackfillJob } from "./sentiment/sentiment.schema";
export { getSentimentOverview, requestSentimentBackfill, type SentimentOverview } from "./sentiment/sentiment.service";
export type { DescriptorCount, EntitySentimentSummary, SentimentRow } from "./sentiment/summarize-sentiment";
export { verifySentiment } from "./sentiment/verify-sentiment";
