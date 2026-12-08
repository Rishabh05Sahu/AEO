import { z } from "zod";
import type { CmsHttp } from "../../content/cms/cms-http";
import { HubSpotError } from "./client";

/**
 * HubSpot OAuth (authorization code grant) for a project-based, marketplace-distributed app.
 * Endpoints are the versioned 2026-03 ones: v1 is deprecated on 2027-02-16. Access tokens last
 * 30 minutes; the refresh token is stored as returned by each refresh (rotation is not documented).
 */
export const HUBSPOT_AUTHORIZE_URL = "https://app.hubspot.com/oauth/authorize";
export const HUBSPOT_TOKEN_URL = "https://api.hubapi.com/oauth/2026-03/token";
export const HUBSPOT_INTROSPECT_URL = "https://api.hubapi.com/oauth/2026-03/token/introspect";
export const HUBSPOT_SCOPES = ["oauth", "crm.objects.contacts.read", "crm.objects.deals.read"] as const;
/** Asked for but not required: an admin may decline, and only lead push (LEAD-04) needs it. */
export const HUBSPOT_OPTIONAL_SCOPES = ["crm.objects.contacts.write"] as const;
export const CONTACTS_WRITE_SCOPE = "crm.objects.contacts.write";

export interface HubSpotAppConfig {
  clientId: string;
  clientSecret: string;
}

export function hubspotAppConfig(env = process.env): HubSpotAppConfig | null {
  const clientId = env.HUBSPOT_CLIENT_ID?.trim();
  const clientSecret = env.HUBSPOT_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function installUrl(input: { clientId: string; redirectUri: string; state: string }) {
  const params = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    scope: HUBSPOT_SCOPES.join(" "),
    optional_scope: HUBSPOT_OPTIONAL_SCOPES.join(" "),
    state: input.state,
  });
  return `${HUBSPOT_AUTHORIZE_URL}?${params.toString().replace(/\+/g, "%20")}`;
}

export interface HubSpotTokens {
  accessToken: string;
  /** Epoch ms. */
  expiresAt: number;
  refreshToken: string;
}

const tokenSchema = z.object({
  access_token: z.string().min(10),
  refresh_token: z.string().min(10),
  expires_in: z.number().int().positive(),
});

async function post(http: CmsHttp, url: string, fields: Record<string, string>) {
  const response = await http({
    url,
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(fields).toString(),
  });
  let json: unknown = null;
  try {
    json = JSON.parse(response.body);
  } catch {
    // Reported by the caller's schema check.
  }
  return { status: response.status, json };
}

async function grant(http: CmsHttp, fields: Record<string, string>, now: number): Promise<HubSpotTokens> {
  const { status, json } = await post(http, HUBSPOT_TOKEN_URL, fields);
  const parsed = tokenSchema.safeParse(json);
  if (status !== 200 || !parsed.success) {
    throw new HubSpotError(`HubSpot did not issue a token (HTTP ${status})`, status === 429 || status >= 500);
  }
  return {
    accessToken: parsed.data.access_token,
    expiresAt: now + parsed.data.expires_in * 1000,
    refreshToken: parsed.data.refresh_token,
  };
}

export const exchangeCode = (
  http: CmsHttp,
  app: HubSpotAppConfig,
  code: string,
  redirectUri: string,
  now = Date.now(),
) =>
  grant(
    http,
    {
      grant_type: "authorization_code",
      client_id: app.clientId,
      client_secret: app.clientSecret,
      redirect_uri: redirectUri,
      code,
    },
    now,
  );

export const refreshTokens = (http: CmsHttp, app: HubSpotAppConfig, refreshToken: string, now = Date.now()) =>
  grant(
    http,
    {
      grant_type: "refresh_token",
      client_id: app.clientId,
      client_secret: app.clientSecret,
      refresh_token: refreshToken,
    },
    now,
  );

const introspectSchema = z.object({
  active: z.boolean(),
  hub_id: z.union([z.number(), z.string()]).transform(String),
  scopes: z.array(z.string()).optional(),
});

/** The HubSpot account (hub id) and granted scopes of an access token. */
export async function introspect(http: CmsHttp, app: HubSpotAppConfig, accessToken: string) {
  const { status, json } = await post(http, HUBSPOT_INTROSPECT_URL, {
    client_id: app.clientId,
    client_secret: app.clientSecret,
    token_type_hint: "access_token",
    token: accessToken,
  });
  const parsed = introspectSchema.safeParse(json);
  if (status !== 200 || !parsed.success || !parsed.data.active) {
    throw new HubSpotError(`HubSpot could not describe the token (HTTP ${status})`, status === 429 || status >= 500);
  }
  const scopes = parsed.data.scopes ?? [];
  const missing = HUBSPOT_SCOPES.filter((s) => s !== "oauth" && !scopes.includes(s));
  if (scopes.length && missing.length) throw new HubSpotError(`HubSpot did not grant: ${missing.join(", ")}`, false);
  return { hubId: parsed.data.hub_id, scopes };
}
