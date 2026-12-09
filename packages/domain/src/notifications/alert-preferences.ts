/** Alert kinds a member can switch off. Values match Notification.kind written by the worker. */
export const ALERT_KINDS = [
  { kind: "visibility.brand_lost", label: "A brand drops out of an AI answer" },
  { kind: "visibility.position_changed", label: "A brand falls in position" },
  { kind: "visibility.brand_gained", label: "A brand newly appears in an AI answer" },
  { kind: "competitor.page_changed", label: "A watched competitor page changes" },
  { kind: "competitor.pricing_changed", label: "A competitor changes a plan or price" },
  { kind: "competitor.features_changed", label: "A competitor adds or removes a feature or integration" },
  { kind: "factcheck.issue_opened", label: "An AI answer contradicts one of your claims" },
  { kind: "content.review_requested", label: "Content is waiting for approval" },
  { kind: "content.review_decided", label: "Content you follow is approved or sent back" },
  { kind: "content.publish_failed", label: "Publishing content to your CMS fails" },
  { kind: "opportunity.new", label: "A high-priority opportunity is detected" },
  { kind: "workflow.notify", label: "A workflow sends a notification" },
  { kind: "ads.alert", label: "Ad recommendations and budget change results" },
  { kind: "competitor.ads_new", label: "A competitor starts new ads (Meta Ad Library, EU/UK)" },
  { kind: "report.weekly", label: "Weekly report: AI visibility, visits, leads, orders and revenue (Mondays)" },
  {
    kind: "lead.captured",
    label: "A new lead comes in from your website form (sales email to members with revenue access)",
  },
] as const;

export type AlertKind = (typeof ALERT_KINDS)[number]["kind"];

export interface AlertPreferences {
  disabledKinds: string[];
  mutedBrandIds: string[];
}

export const DEFAULT_PREFERENCES: AlertPreferences = { disabledKinds: [], mutedBrandIds: [] };

/** Missing preferences mean "notify": members never miss alerts by default. */
export function shouldNotify(preferences: AlertPreferences | undefined, kind: string, brandId: string | null): boolean {
  if (!preferences) return true;
  if (preferences.disabledKinds.includes(kind)) return false;
  return !(brandId && preferences.mutedBrandIds.includes(brandId));
}
