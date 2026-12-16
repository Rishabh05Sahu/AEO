import type { JobQueue, JobRegistration, SystemJobRegistration } from "@statwide/jobs";
import { robotsCheckRegistration } from "./crawler-access/robots-check.handler";
import { checkPageRegistration } from "./competitors/monitoring/check-page.handler";
import { pageCheckDispatcher } from "./competitors/monitoring/dispatch-page-checks";
import { discoverCompetitorsRegistration } from "./competitors/discovery/discover.job";
import { battlecardRegistration } from "./competitors/battlecards/battlecard.job";
import { extractFactsRegistration } from "./competitors/facts/extract-facts.job";
import { groupFeaturesRegistration } from "./competitors/features-matrix/group-features.job";
import { extractPricingRegistration } from "./competitors/pricing/extract-pricing.job";
import { spendSyncDispatcher, spendSyncRegistration } from "./ads/api/sync.job";
import { clientReportDispatcher, clientReportEmailRegistration } from "./client-reports/delivery.job";
import { drainFlushDispatcher } from "./crawler-analytics/drain-flush.job";
import { processLogRegistration } from "./crawler-analytics/process-log.job";
import { checkAnswersRegistration } from "./factcheck/check-answers.job";
import { verifyConnectionRegistration } from "./content/cms/verify-connection.job";
import { generateDraftRegistration } from "./content/generate.job";
import { publishRegistration } from "./content/publish.job";
import { discoverPromptsRegistration } from "./prompts/discovery/discover-prompts.handler";
import { clusterTopicsRegistration } from "./prompts/topics/cluster-topics.handler";
import { monitoringDispatcher } from "./visibility/dispatch-schedules";
import { inventoryDispatcher } from "./website/dispatch-inventory";
import { detectOpportunitiesRegistration, opportunityDispatcher } from "./opportunities/detect.job";
import { answerQuestionRegistration } from "./analyst/answer.job";
import { advanceRegistration } from "./workflows/advance.job";
import { runColumnRegistration } from "./sheets/run-column.job";
import { executeChangeRegistration } from "./ads/execute-change.job";
import { generateCreativesRegistration } from "./ads/generate-creatives.job";
import { adSyncDispatcher, syncCompetitorAdsRegistration } from "./ads/sync-competitor-ads.job";
import { syncCatalogRegistration } from "./content/cms/shopify/catalog";
import { followUpRegistration } from "./leads/follow-up";
import { whatsappFollowUpRegistration } from "./whatsapp/follow-up.job";
import { whatsappLeadAlertRegistration } from "./whatsapp/alert.job";
import { notifySalesRegistration } from "./leads/notify-sales.job";
import { metaAudienceRegistration } from "./meta/audience.job";
import { metaCapiRegistration } from "./meta/capi.job";
import { metaFetchLeadRegistration } from "./meta/fetch-lead.job";
import { metaSyncDispatcher, metaSyncRegistration } from "./meta/sync-insights.job";
import { ga4SyncDispatcher, ga4SyncRegistration } from "./google/ga4-sync.job";
import { searchSyncDispatcher, searchSyncRegistration } from "./google/sync.job";
import { orderSyncDispatcher, syncOrdersRegistration } from "./orders/sync-orders.job";
import { syncWooOrdersRegistration } from "./orders/woo-sync.job";
import { weeklyReportDispatcher, weeklyReportRegistration } from "./reports/weekly-report.job";
import { pushCrmRegistration } from "./leads/push-crm.job";
import { attributeRegistration } from "./revenue/attribute.job";
import { crmSyncDispatcher, crmSyncRegistration } from "./revenue/crm-sync.job";
import { rescanRegistration } from "./shopping/scan";
import { deliverRegistration, webhookDispatcher } from "./webhooks/deliver.job";
import { workflowDispatcher } from "./workflows/dispatch";
import { pageInventoryRegistration } from "./website/page-inventory.handler";
import { runPromptRegistration } from "./visibility/run-prompt.handler";
import { sentimentBackfillRegistration } from "./visibility/sentiment/sentiment-backfill.handler";

/** Every job handler the workers app runs. Imported by workers only. */
export const JOB_REGISTRATIONS: readonly JobRegistration[] = [
  robotsCheckRegistration,
  runPromptRegistration,
  discoverPromptsRegistration,
  pageInventoryRegistration,
  sentimentBackfillRegistration,
  clusterTopicsRegistration,
  checkPageRegistration,
  extractPricingRegistration,
  discoverCompetitorsRegistration,
  extractFactsRegistration,
  groupFeaturesRegistration,
  battlecardRegistration,
  processLogRegistration,
  checkAnswersRegistration,
  generateDraftRegistration,
  verifyConnectionRegistration,
  publishRegistration,
  detectOpportunitiesRegistration,
  answerQuestionRegistration,
  advanceRegistration,
  runColumnRegistration,
  executeChangeRegistration,
  syncCompetitorAdsRegistration,
  generateCreativesRegistration,
  syncCatalogRegistration,
  syncOrdersRegistration,
  searchSyncRegistration,
  ga4SyncRegistration,
  syncWooOrdersRegistration,
  weeklyReportRegistration,
  clientReportEmailRegistration,
  spendSyncRegistration,
  attributeRegistration,
  crmSyncRegistration,
  rescanRegistration,
  deliverRegistration,
  notifySalesRegistration,
  followUpRegistration,
  whatsappFollowUpRegistration,
  whatsappLeadAlertRegistration,
  pushCrmRegistration,
  metaSyncRegistration,
  metaCapiRegistration,
  metaFetchLeadRegistration,
  metaAudienceRegistration,
];

/** Recurring platform jobs; they need the queue to publish tenant jobs. */
export function systemJobs(queue: JobQueue): SystemJobRegistration[] {
  return [
    monitoringDispatcher(queue),
    inventoryDispatcher(queue),
    pageCheckDispatcher(queue),
    opportunityDispatcher(queue),
    workflowDispatcher(queue),
    webhookDispatcher(queue),
    adSyncDispatcher(queue),
    metaSyncDispatcher(queue),
    orderSyncDispatcher(queue),
    searchSyncDispatcher(queue),
    drainFlushDispatcher(queue),
    ga4SyncDispatcher(queue),
    weeklyReportDispatcher(queue),
    clientReportDispatcher(queue),
    crmSyncDispatcher(queue),
    spendSyncDispatcher(queue),
  ];
}

/** Test hook (worker-side only): forget cached crawler IP-range files. */
export { clearRangeCache } from "./crawler-analytics/range-loader";

export { setWorkerQueue } from "./shared/worker-queue";
