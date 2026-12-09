import { metaAdsWriter } from "../meta/writer";

/**
 * ADV-20: the write side of an ad platform API. Meta is live for accounts linked through a Meta
 * connection (ADR 0043); Google Ads and LinkedIn still need credentials only the customer can
 * obtain, so their approved changes end "blocked".
 */
export interface AdsWriter {
  readonly platform: string;
  /** Must be idempotent for the same key: a retried call never applies the change twice. */
  setDailyBudget(input: {
    organizationId: string;
    accountId: string;
    accountName: string;
    campaign: string;
    budgetMicros: bigint;
    idempotencyKey: string;
  }): Promise<{
    reference: string;
  }>;
}

let overrides: Map<string, AdsWriter> | undefined;

/** Test hook: provide writers by platform (e.g. a recording fake). */
export function setAdsWriterOverride(writers: AdsWriter[] | undefined): void {
  overrides = writers ? new Map(writers.map((w) => [w.platform, w])) : undefined;
}

/** The writer for an account: a test override, or Meta for accounts linked to a connection. */
export function getAdsWriter(
  platform: string,
  account?: { source: string; externalId: string | null },
): AdsWriter | null {
  if (overrides) return overrides.get(platform) ?? null;
  if (platform === "meta" && account?.source === "api" && account.externalId) return metaAdsWriter;
  return null;
}

/** What each platform needs before changes can be applied by API. Shown in the UI. */
export const CONNECTION_REQUIREMENTS: Record<string, string> = {
  google_ads: "Google Ads API developer token (Basic access) and an OAuth client; apply in the Google Ads API Center.",
  meta: "Connect Meta on the Ads tab and link this ad account (needs ads_management, approved in Meta App Review).",
  linkedin: "LinkedIn Marketing Developer Platform access (Advertising API) approved for your app.",
  chatgpt_ads:
    "OpenAI has no public ads API yet; upload ChatGPT Ads reports and make budget changes in OpenAI's ads manager.",
};
