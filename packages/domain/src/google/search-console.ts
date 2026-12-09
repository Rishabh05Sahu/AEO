import { withTenant } from "@statwide/db";
import { z } from "zod";
import type { CmsHttp } from "../content/cms/cms-http";
import { cmsHttp } from "../content/cms/default-http";
import { GoogleError, googleAppConfig, openGoogleTokens, refreshGoogleTokens, sealGoogleTokens } from "./oauth";

const API = "https://www.googleapis.com/webmasters/v3";
const REFRESH_MARGIN_MS = 5 * 60_000;
export const RECONNECT_GOOGLE = "Google access was revoked or expired; connect Google again from the Prompts page";
/** Search Console returns at most 25,000 rows per request; the top 5,000 queries are enough. */
export const QUERY_LIMIT = 5000;

/**
 * A live access token for the brand's Google connection. Near expiry it refreshes under a row
 * lock; a refused refresh token clears the credential and asks for a new connection.
 */
export async function googleAccessToken(
  organizationId: string,
  connectionId: string,
  http: CmsHttp = cmsHttp(),
  now: () => number = Date.now,
): Promise<string> {
  const outcome = await withTenant(organizationId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM google_connections WHERE id = ${connectionId}::uuid FOR UPDATE`;
    const row = await tx.googleConnection.findFirst({ where: { id: connectionId }, select: { secret: true } });
    const tokens = row?.secret ? openGoogleTokens(organizationId, row.secret) : null;
    if (!tokens) return { error: RECONNECT_GOOGLE } as const;
    if (tokens.expiresAt - now() > REFRESH_MARGIN_MS) return { token: tokens.accessToken } as const;
    const app = googleAppConfig();
    if (!app) return { error: "Google is not configured on this server" } as const;
    try {
      const fresh = await refreshGoogleTokens(http, app, tokens.refreshToken, now());
      await tx.googleConnection.update({
        where: { id: connectionId },
        data: { secret: sealGoogleTokens(organizationId, fresh) },
      });
      return { token: fresh.accessToken } as const;
    } catch (error) {
      if (!(error instanceof GoogleError) || error.retryable) throw error;
      await tx.googleConnection.update({
        where: { id: connectionId },
        data: { secret: null, status: "failed", statusMessage: RECONNECT_GOOGLE },
      });
      return { error: RECONNECT_GOOGLE } as const;
    }
  });
  if (!outcome.token) throw new GoogleError(outcome.error ?? RECONNECT_GOOGLE, false);
  return outcome.token;
}

/** One authenticated Google API call (JSON). */
export async function googleCall(http: CmsHttp, token: string, url: string, body?: unknown): Promise<unknown> {
  let response;
  try {
    response = await http({
      url,
      method: body === undefined ? "GET" : "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    throw new GoogleError(`Could not reach Google: ${(error as Error).message}`, true);
  }
  if (response.status === 401) throw new GoogleError(RECONNECT_GOOGLE, false, 401);
  if (response.status === 403)
    throw new GoogleError("This Google account cannot read that Google property", false, 403);
  if (response.status >= 400)
    throw new GoogleError(`Google returned HTTP ${response.status}`, response.status === 429 || response.status >= 500);
  try {
    return JSON.parse(response.body) as unknown;
  } catch {
    throw new GoogleError("Google returned a response that is not JSON", false);
  }
}

const sitesSchema = z.object({
  siteEntry: z.array(z.object({ siteUrl: z.string(), permissionLevel: z.string() })).default([]),
});

/** Properties the account can read (unverified ones excluded). */
export async function listSearchConsoleSites(http: CmsHttp, token: string): Promise<string[]> {
  const parsed = sitesSchema.safeParse(await googleCall(http, token, `${API}/sites`));
  if (!parsed.success) throw new GoogleError("Unexpected Search Console sites response", false);
  return parsed.data.siteEntry.filter((s) => s.permissionLevel !== "siteUnverifiedUser").map((s) => s.siteUrl);
}

/** The property that best matches the brand's domain: the domain property, then a URL prefix. */
export function pickSite(sites: string[], domain: string): string | null {
  const d = domain.toLowerCase().replace(/^www\./, "");
  return (
    sites.find((s) => s === `sc-domain:${d}`) ??
    sites.find((s) => {
      try {
        return new URL(s).hostname.replace(/^www\./, "") === d;
      } catch {
        return false;
      }
    }) ??
    null
  );
}

const rowsSchema = z.object({
  rows: z
    .array(
      z.object({
        keys: z.array(z.string()).min(1),
        clicks: z.number(),
        impressions: z.number(),
        position: z.number(),
      }),
    )
    .default([]),
});
export type SearchRow = { query: string; clicks: number; impressions: number; position: number };

/** Top queries by impressions for a date range (Google Search, web). */
export async function topQueries(
  http: CmsHttp,
  token: string,
  site: string,
  range: { startDate: string; endDate: string },
): Promise<SearchRow[]> {
  const json = await googleCall(http, token, `${API}/sites/${encodeURIComponent(site)}/searchAnalytics/query`, {
    ...range,
    dimensions: ["query"],
    type: "web",
    rowLimit: QUERY_LIMIT,
  });
  const parsed = rowsSchema.safeParse(json);
  if (!parsed.success) throw new GoogleError("Unexpected Search Console query response", false);
  return parsed.data.rows.map((r) => ({
    query: r.keys[0]!.slice(0, 500),
    clicks: Math.round(r.clicks),
    impressions: Math.round(r.impressions),
    position: r.position,
  }));
}
