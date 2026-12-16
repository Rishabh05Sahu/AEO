import { aiSourceForHost } from "../crawler-analytics/classify";

/**
 * Traffic channel of a visit, from its referrer and landing URL. Rules are versioned: a session
 * keeps the version that classified it. Known blind spot: Google AI Overviews and AI Mode send
 * google.com as referrer, so those visits count as search.
 * v2: an AI visit that also carries a paid signal (an ad click id or a paid utm_medium) is an ad
 * shown inside the assistant, e.g. ChatGPT Ads; its engine becomes "<engine> Ads" so paid and
 * organic AI traffic are never counted together.
 */
export const CHANNEL_RULES_VERSION = "channels-v2";

export const CHANNELS = ["ai", "search", "social", "paid", "email", "referral", "direct"] as const;
export type Channel = (typeof CHANNELS)[number];

export interface Classified {
  channel: Channel;
  aiEngine: string | null;
  /** External referrer host; null for direct visits and navigation within the site. */
  referrerHost: string | null;
  landingPath: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
}

/** utm_source values assistants (or people) use without a hostname. */
export const AI_UTM_NAMES: Record<string, string> = {
  chatgpt: "ChatGPT",
  openai: "ChatGPT",
  perplexity: "Perplexity",
  gemini: "Gemini",
  copilot: "Copilot",
  claude: "Claude",
};
const CLICK_IDS = ["gclid", "gbraid", "wbraid", "fbclid", "msclkid", "li_fat_id", "ttclid"];
const PAID_MEDIUMS = /^(cpc|ppc|cpm|cpv|paid.*|display|retargeting|sem)$/;
const SEARCH = [
  /(^|\.)google\.[a-z.]+$/,
  /(^|\.)bing\.com$/,
  /(^|\.)duckduckgo\.com$/,
  /(^|\.)yahoo\.com$/,
  /(^|\.)yandex\.[a-z.]+$/,
  /(^|\.)baidu\.com$/,
  /(^|\.)ecosia\.org$/,
  /^search\.brave\.com$/,
];
const SOCIAL = [
  "facebook.com",
  "fb.com",
  "instagram.com",
  "linkedin.com",
  "lnkd.in",
  "t.co",
  "x.com",
  "twitter.com",
  "reddit.com",
  "youtube.com",
  "pinterest.com",
  "tiktok.com",
  "threads.net",
];

const matchesHost = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);
const clip = (v: string | null, n = 200) => (v ? v.trim().slice(0, n) || null : null);

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * Classifies one landing. `siteHosts` are the customer's own hosts: a referrer from them is
 * navigation within the site, not a source.
 */
export function classifyVisit(input: { pageUrl: string; referrer: string | null; siteHosts: string[] }): Classified {
  const page = new URL(input.pageUrl);
  const q = page.searchParams;
  const utmSource = clip(q.get("utm_source"));
  const utmMedium = clip(q.get("utm_medium"))?.toLowerCase() ?? null;
  const utmCampaign = clip(q.get("utm_campaign"));
  const host = hostOf(input.referrer);
  const internal = host !== null && input.siteHosts.some((h) => matchesHost(host, h.replace(/^www\./, "")));
  const referrerHost = internal ? null : host;
  const base = { referrerHost, landingPath: page.pathname.slice(0, 500) || "/", utmSource, utmMedium, utmCampaign };

  const source = utmSource?.toLowerCase() ?? "";
  const aiEngine =
    (referrerHost && aiSourceForHost(referrerHost)) ||
    (source && (aiSourceForHost(source.replace(/^https?:\/\//, "").split("/")[0]!) ?? AI_UTM_NAMES[source])) ||
    null;
  const paidSignal = CLICK_IDS.some((id) => q.has(id)) || Boolean(utmMedium && PAID_MEDIUMS.test(utmMedium));
  if (aiEngine) return { ...base, channel: "ai", aiEngine: paidSignal ? `${aiEngine} Ads` : aiEngine };

  const result = (channel: Channel): Classified => ({ ...base, channel, aiEngine: null });
  if (paidSignal) return result("paid");
  if (utmMedium === "email" || utmMedium === "newsletter") return result("email");
  if (referrerHost) {
    if (SEARCH.some((r) => r.test(referrerHost))) return result("search");
    if (SOCIAL.some((d) => matchesHost(referrerHost, d))) return result("social");
    return result("referral");
  }
  if (utmMedium === "social") return result("social");
  if (utmMedium === "organic") return result("search");
  return result(utmSource ? "referral" : "direct");
}

/** Whether a landing names its own source (and so starts a new session even inside 30 minutes). */
export const namesSource = (c: Classified) => c.referrerHost !== null || c.utmSource !== null || c.channel === "paid";
