import { z } from "zod";
import type { CmsHttp } from "../../content/cms/cms-http";
import { decimalToMicros } from "../../meta/mapping";
import {
  AdsApiError,
  GOOGLE_ADS_API,
  LINKEDIN_API,
  LINKEDIN_VERSION,
  SPEND_LABEL,
  type SpendApp,
  type SpendPlatform,
} from "./providers";

export interface SpendAccount {
  externalId: string;
  name: string;
  currency: string;
}
export interface SpendDay {
  campaign: string;
  day: string;
  impressions: number;
  clicks: number;
  costMicros: bigint;
  conversions: string;
  conversionValue: string | null;
}

const MAX_PAGES = 50;

async function call<T>(
  platform: SpendPlatform,
  http: CmsHttp,
  request: { url: string; method: "GET" | "POST"; headers: Record<string, string>; body?: string },
  schema: z.ZodType<T>,
): Promise<T> {
  const response = await http(request);
  if (response.status < 200 || response.status >= 300) {
    const detail = response.body.slice(0, 200).replace(/\s+/g, " ");
    throw new AdsApiError(
      `${SPEND_LABEL[platform]} API error (HTTP ${response.status}): ${detail}`,
      response.status === 429 || response.status >= 500,
    );
  }
  const parsed = schema.safeParse(JSON.parse(response.body));
  if (!parsed.success) throw new AdsApiError(`${SPEND_LABEL[platform]} returned an unexpected response`, false);
  return parsed.data;
}

// ---------------------------------------------------------------- Google Ads (GAQL)
function googleHeaders(token: string, app: SpendApp) {
  return {
    authorization: `Bearer ${token}`,
    "developer-token": app.developerToken ?? "",
    "content-type": "application/json",
    ...(app.loginCustomerId ? { "login-customer-id": app.loginCustomerId } : {}),
  };
}

const gaqlPage = <T extends z.ZodType>(row: T) =>
  z.object({ results: z.array(row).default([]), nextPageToken: z.string().optional() });

async function gaql<T>(
  http: CmsHttp,
  token: string,
  app: SpendApp,
  customerId: string,
  query: string,
  row: z.ZodType<T>,
) {
  const rows: T[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page: { results: T[]; nextPageToken?: string } = await call(
      "google_ads",
      http,
      {
        url: `${GOOGLE_ADS_API}/customers/${customerId}/googleAds:search`,
        method: "POST",
        headers: googleHeaders(token, app),
        body: JSON.stringify({ query, ...(pageToken ? { pageToken } : {}) }),
      },
      gaqlPage(row),
    );
    rows.push(...page.results);
    pageToken = page.nextPageToken;
    if (!pageToken) break;
  }
  return rows;
}

const googleCustomer = z.object({
  customer: z.object({
    descriptiveName: z.string().optional(),
    currencyCode: z.string(),
    manager: z.boolean().optional(),
  }),
});
const googleDay = z.object({
  campaign: z.object({ name: z.string().optional() }),
  segments: z.object({ date: z.string() }),
  metrics: z.object({
    costMicros: z.string().optional(),
    impressions: z.string().optional(),
    clicks: z.string().optional(),
    conversions: z.number().optional(),
    conversionsValue: z.number().optional(),
  }),
});

// ---------------------------------------------------------------- LinkedIn (Rest.li 2.0)
const linkedinHeaders = (token: string) => ({
  authorization: `Bearer ${token}`,
  "LinkedIn-Version": LINKEDIN_VERSION,
  "X-Restli-Protocol-Version": "2.0.0",
});
const liDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `(year:${y},month:${m},day:${d})`;
};
const liAnalytics = z.object({
  elements: z.array(
    z.object({
      pivotValues: z.array(z.string()).default([]),
      dateRange: z.object({ start: z.object({ year: z.number(), month: z.number(), day: z.number() }) }),
      costInLocalCurrency: z.string().optional(),
      impressions: z.number().optional(),
      clicks: z.number().optional(),
      externalWebsiteConversions: z.number().optional(),
    }),
  ),
});

/** Ad accounts the connected user can read, for linking. Google manager accounts are left out. */
export async function listSpendAccounts(
  platform: SpendPlatform,
  http: CmsHttp,
  token: string,
  app: SpendApp,
): Promise<SpendAccount[]> {
  if (platform === "google_ads") {
    const { resourceNames } = await call(
      platform,
      http,
      { url: `${GOOGLE_ADS_API}/customers:listAccessibleCustomers`, method: "GET", headers: googleHeaders(token, app) },
      z.object({ resourceNames: z.array(z.string()).default([]) }),
    );
    const accounts: SpendAccount[] = [];
    for (const name of resourceNames.slice(0, 50)) {
      const id = name.replace("customers/", "");
      const [row] = await gaql(
        http,
        token,
        app,
        id,
        "SELECT customer.descriptive_name, customer.currency_code, customer.manager FROM customer",
        googleCustomer,
      );
      if (row && !row.customer.manager)
        accounts.push({
          externalId: id,
          name: row.customer.descriptiveName || id,
          currency: row.customer.currencyCode,
        });
    }
    return accounts;
  }
  const page = await call(
    platform,
    http,
    {
      url: `${LINKEDIN_API}/adAccounts?q=search&search=(status:(values:List(ACTIVE)))&count=100`,
      method: "GET",
      headers: linkedinHeaders(token),
    },
    z.object({ elements: z.array(z.object({ id: z.number(), name: z.string(), currency: z.string() })) }),
  );
  return page.elements.map((a) => ({ externalId: String(a.id), name: a.name, currency: a.currency }));
}

/** Daily spend, clicks and conversions per campaign between two ISO dates (inclusive). */
export async function fetchSpendDays(
  platform: SpendPlatform,
  http: CmsHttp,
  token: string,
  app: SpendApp,
  externalId: string,
  since: string,
  until: string,
): Promise<SpendDay[]> {
  if (platform === "google_ads") {
    const rows = await gaql(
      http,
      token,
      app,
      externalId,
      `SELECT campaign.name, segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${since}' AND '${until}'`,
      googleDay,
    );
    return rows.map((r) => ({
      campaign: r.campaign.name?.trim() || "(unnamed campaign)",
      day: r.segments.date,
      impressions: Number(r.metrics.impressions ?? 0),
      clicks: Number(r.metrics.clicks ?? 0),
      costMicros: BigInt(r.metrics.costMicros ?? "0"),
      conversions: (r.metrics.conversions ?? 0).toFixed(2),
      conversionValue: r.metrics.conversionsValue === undefined ? null : r.metrics.conversionsValue.toFixed(2),
    }));
  }
  const account = encodeURIComponent(`urn:li:sponsoredAccount:${externalId}`);
  const analytics = await call(
    platform,
    http,
    {
      url: `${LINKEDIN_API}/adAnalytics?q=analytics&pivot=CAMPAIGN&timeGranularity=DAILY&dateRange=(start:${liDate(since)},end:${liDate(until)})&accounts=List(${account})&fields=costInLocalCurrency,impressions,clicks,externalWebsiteConversions,dateRange,pivotValues`,
      method: "GET",
      headers: linkedinHeaders(token),
    },
    liAnalytics,
  );
  const campaigns = await call(
    platform,
    http,
    {
      url: `${LINKEDIN_API}/adAccounts/${externalId}/adCampaigns?q=search&count=1000`,
      method: "GET",
      headers: linkedinHeaders(token),
    },
    z.object({ elements: z.array(z.object({ id: z.number(), name: z.string() })) }),
  ).catch(() => ({ elements: [] as { id: number; name: string }[] }));
  const names = new Map(campaigns.elements.map((c) => [`urn:li:sponsoredCampaign:${c.id}`, c.name]));
  const pad = (n: number) => String(n).padStart(2, "0");
  return analytics.elements.map((e) => {
    const urn = e.pivotValues[0] ?? "";
    const s = e.dateRange.start;
    return {
      campaign: names.get(urn) ?? (urn.split(":").pop() || "(unnamed campaign)"),
      day: `${s.year}-${pad(s.month)}-${pad(s.day)}`,
      impressions: e.impressions ?? 0,
      clicks: e.clicks ?? 0,
      costMicros: decimalToMicros(e.costInLocalCurrency ?? "0"),
      conversions: (e.externalWebsiteConversions ?? 0).toFixed(2),
      conversionValue: null,
    };
  });
}
