import { CHANNEL_RULES_VERSION, classifyVisit, type Classified } from "../revenue/channel";

/**
 * ORD-01: the traffic source of a store order, from Shopify's own customer journey (first and
 * last visit before the purchase). Same channel rules as tracked sessions, so an order from a
 * ChatGPT link counts as "ai / ChatGPT" and one from a ChatGPT ad as "ai / ChatGPT Ads".
 */
export interface ShopifyVisit {
  landingPage?: string | null;
  referrerUrl?: string | null;
  utmParameters?: { source?: string | null; medium?: string | null; campaign?: string | null } | null;
}

export interface OrderSource {
  channel: string;
  aiEngine: string | null;
  firstChannel: string | null;
  firstAiEngine: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  referrerHost: string | null;
  landingPath: string | null;
  journeyKnown: boolean;
  rulesVersion: string;
}

/** Landing URL with Shopify's separately reported UTM values added when the URL lacks them. */
function landingUrl(visit: ShopifyVisit, storeHost: string): URL | null {
  const raw = visit.landingPage?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw, `https://${storeHost}`);
  } catch {
    return null;
  }
  const utm = visit.utmParameters;
  for (const [key, value] of [
    ["utm_source", utm?.source],
    ["utm_medium", utm?.medium],
    ["utm_campaign", utm?.campaign],
  ] as const)
    if (value && !url.searchParams.has(key)) url.searchParams.set(key, value);
  return url;
}

function classify(visit: ShopifyVisit | null | undefined, storeHosts: string[]): Classified | null {
  if (!visit) return null;
  const url = landingUrl(visit, storeHosts[0] ?? "store.invalid");
  if (!url) return null;
  const hosts = [...new Set([...storeHosts, url.hostname.toLowerCase().replace(/^www\./, "")])];
  return classifyVisit({ pageUrl: url.toString(), referrer: visit.referrerUrl ?? null, siteHosts: hosts });
}

/** `storeHosts`: the shop's own hosts (myshopify domain and primary domain), never a source. */
export function orderSource(
  journey: { firstVisit?: ShopifyVisit | null; lastVisit?: ShopifyVisit | null } | null | undefined,
  storeHosts: string[],
): OrderSource {
  const last = classify(journey?.lastVisit, storeHosts);
  const first = classify(journey?.firstVisit, storeHosts) ?? last;
  return {
    channel: last?.channel ?? "unknown",
    aiEngine: last?.aiEngine ?? null,
    firstChannel: first?.channel ?? null,
    firstAiEngine: first?.aiEngine ?? null,
    utmSource: last?.utmSource ?? null,
    utmMedium: last?.utmMedium ?? null,
    utmCampaign: last?.utmCampaign ?? null,
    referrerHost: last?.referrerHost ?? null,
    landingPath: last?.landingPath ?? null,
    journeyKnown: Boolean(last),
    rulesVersion: CHANNEL_RULES_VERSION,
  };
}

/** Decimal money string ("1499.00") to exact micros. */
export function moneyToMicros(amount: string): bigint {
  const match = /^(-?)(\d+)(?:\.(\d{1,6}))?$/.exec(amount.trim());
  if (!match) throw new Error(`Invalid money amount: ${amount}`);
  const [, sign, whole, fraction = ""] = match;
  const micros = BigInt(whole!) * 1_000_000n + BigInt(fraction.padEnd(6, "0"));
  return sign ? -micros : micros;
}
