export { ATTRIBUTION_CLASSES, ATTRIBUTION_MODEL, type AttributionClass } from "./attribution";
export { CHANNEL_RULES_VERSION, CHANNELS, classifyVisit } from "./channel";
export { recordTrackingEvent } from "./collect.service";
export { importContacts, importDeals, requestAttribution } from "./crm-import.service";
export type { Money } from "./funnel";
export { getRevenue } from "./revenue-query.service";
export { MAX_CRM_ROWS, PERIODS } from "./revenue.schema";
export { createTrackingSite, updateTrackingSite } from "./site.service";
export { trackerScript } from "./tracker-script";
export {
  beginHubSpotInstall,
  completeHubSpotInstall,
  disconnectCrm,
  hubspotAvailable,
  requestCrmSync,
  type HubSpotInstallState,
} from "./hubspot/connection.service";
