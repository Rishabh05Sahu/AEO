import { z } from "zod";
import type { CmsHttp } from "../content/cms/cms-http";
import { CHANNEL_RULES_VERSION, classifyVisit } from "../revenue/channel";
import { GoogleError } from "./oauth";
import { googleCall } from "./search-console";

/**
 * A13 GA4: the properties an account can read (Admin API) and daily sessions and key events by
 * session source and medium (Data API). Sources are classified with the same channel rules as our
 * tracked visits, so "chatgpt.com / referral" counts as ai / ChatGPT and a ChatGPT ad as ChatGPT Ads.
 */
const ADMIN_API = "https://analyticsadmin.googleapis.com/v1beta";
const DATA_API = "https://analyticsdata.googleapis.com/v1beta";
export const GA4_ROW_LIMIT = 10_000;

export interface Ga4Property {
  id: string;
  name: string;
}

const summariesSchema = z.object({
  accountSummaries: z
    .array(
      z.object({
        displayName: z.string().optional(),
        propertySummaries: z
          .array(z.object({ property: z.string().regex(/^properties\/\d+$/), displayName: z.string() }))
          .default([]),
      }),
    )
    .default([]),
});

export async function listGa4Properties(http: CmsHttp, token: string): Promise<Ga4Property[]> {
  const parsed = summariesSchema.safeParse(await googleCall(http, token, `${ADMIN_API}/accountSummaries?pageSize=200`));
  if (!parsed.success) throw new GoogleError("Unexpected Google Analytics accounts response", false);
  return parsed.data.accountSummaries.flatMap((a) =>
    a.propertySummaries.map((p) => ({
      id: p.property,
      name: a.displayName ? `${a.displayName} › ${p.displayName}` : p.displayName,
    })),
  );
}

/** A property named after the brand's domain or brand, else the only one. */
export function pickGa4Property(properties: Ga4Property[], hints: string[]): string | null {
  const lower = hints.map((h) => h.toLowerCase().replace(/^www\./, "")).filter((h) => h.length >= 3);
  const named = properties.find((p) => lower.some((h) => p.name.toLowerCase().includes(h)));
  return named?.id ?? (properties.length === 1 ? properties[0]!.id : null);
}

const reportSchema = z.object({
  rows: z
    .array(
      z.object({
        dimensionValues: z.array(z.object({ value: z.string() })).length(3),
        metricValues: z.array(z.object({ value: z.string() })).length(2),
      }),
    )
    .default([]),
});

export interface Ga4Row {
  date: string;
  source: string;
  medium: string;
  sessions: number;
  keyEvents: number;
}

/** Sessions and key events per day, session source and medium. */
export async function ga4Report(
  http: CmsHttp,
  token: string,
  property: string,
  range: { startDate: string; endDate: string },
): Promise<Ga4Row[]> {
  const json = await googleCall(http, token, `${DATA_API}/${property}:runReport`, {
    dateRanges: [range],
    dimensions: [{ name: "date" }, { name: "sessionSource" }, { name: "sessionMedium" }],
    metrics: [{ name: "sessions" }, { name: "keyEvents" }],
    limit: GA4_ROW_LIMIT,
  });
  const parsed = reportSchema.safeParse(json);
  if (!parsed.success) throw new GoogleError("Unexpected Google Analytics report response", false);
  return parsed.data.rows.map((r) => {
    const [d, source, medium] = r.dimensionValues.map((v) => v.value);
    return {
      date: `${d!.slice(0, 4)}-${d!.slice(4, 6)}-${d!.slice(6, 8)}`,
      source: source!.slice(0, 200),
      medium: medium!.slice(0, 100),
      sessions: Math.round(Number(r.metricValues[0]!.value) || 0),
      keyEvents: Number(r.metricValues[1]!.value) || 0,
    };
  });
}

const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/**
 * GA4 reports a session's source and medium, not the raw referrer: a domain-like source with a
 * referral medium is treated as that referrer, anything else as UTM values.
 */
export function classifyGa4(row: { source: string; medium: string }, siteHosts: string[]) {
  const source = row.source.trim();
  const medium = row.medium.trim().toLowerCase();
  if (source === "(direct)" || medium === "(none)")
    return { channel: "direct", aiEngine: null, rulesVersion: CHANNEL_RULES_VERSION };
  const referral = medium === "referral" && DOMAIN.test(source);
  const page = new URL(`https://${siteHosts[0] ?? "site.invalid"}/`);
  if (!referral) {
    page.searchParams.set("utm_source", source);
    if (medium && medium !== "(not set)") page.searchParams.set("utm_medium", medium);
  }
  const c = classifyVisit({
    pageUrl: page.toString(),
    referrer: referral ? `https://${source}/` : null,
    siteHosts,
  });
  return { channel: c.channel, aiEngine: c.aiEngine, rulesVersion: CHANNEL_RULES_VERSION };
}
