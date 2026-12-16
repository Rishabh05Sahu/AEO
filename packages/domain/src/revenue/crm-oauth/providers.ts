import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { CmsHttp } from "../../content/cms/cms-http";

/**
 * C3.2: OAuth for the CRMs beyond HubSpot. Read-only scopes; tokens are sealed per organization.
 * - Salesforce: web-server flow with PKCE; the instance URL comes with the token.
 * - Zoho CRM: the account's data centre answers on its own accounts server (accounts-server in
 *   the callback), which must be one of Zoho's; the API domain comes with the token.
 */
export const OAUTH_CRMS = ["salesforce", "zoho"] as const;
export type OAuthCrm = (typeof OAUTH_CRMS)[number];
export const CRM_LABEL: Record<OAuthCrm | "hubspot", string> = {
  hubspot: "HubSpot",
  salesforce: "Salesforce",
  zoho: "Zoho CRM",
};

export class CrmError extends Error {
  override readonly name = "CrmError";
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export interface CrmApp {
  clientId: string;
  clientSecret: string;
  /** Salesforce: login host (production or a My Domain); Zoho: the default accounts server. */
  authBase: string;
}

export function crmAppConfig(provider: OAuthCrm, env = process.env): CrmApp | null {
  const prefix = provider === "salesforce" ? "SALESFORCE" : "ZOHO";
  const clientId = env[`${prefix}_CLIENT_ID`]?.trim();
  const clientSecret = env[`${prefix}_CLIENT_SECRET`]?.trim();
  if (!clientId || !clientSecret) return null;
  const fallback = provider === "salesforce" ? "https://login.salesforce.com" : "https://accounts.zoho.com";
  const authBase = (env[`${prefix}_AUTH_URL`]?.trim() || fallback).replace(/\/$/, "");
  return { clientId, clientSecret, authBase };
}

const ZOHO_ACCOUNTS = /^https:\/\/accounts\.zoho\.(com|eu|in|com\.au|jp|com\.cn|sa|ca|uk)$/;
/** Only Zoho's own accounts servers may receive the code and client secret. */
export const zohoAccountsServer = (value: string | null, fallback: string) =>
  value && ZOHO_ACCOUNTS.test(value.replace(/\/$/, "")) ? value.replace(/\/$/, "") : fallback;

export const SALESFORCE_SCOPES = "api refresh_token";
export const ZOHO_SCOPES =
  "ZohoCRM.modules.leads.READ,ZohoCRM.modules.contacts.READ,ZohoCRM.modules.deals.READ,ZohoCRM.org.READ";

export const pkcePair = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

export function crmAuthorizeUrl(
  provider: OAuthCrm,
  app: CrmApp,
  input: { redirectUri: string; state: string; codeChallenge?: string },
) {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: app.clientId,
    redirect_uri: input.redirectUri,
    state: input.state,
  });
  if (provider === "salesforce") {
    params.set("scope", SALESFORCE_SCOPES);
    if (input.codeChallenge) {
      params.set("code_challenge", input.codeChallenge);
      params.set("code_challenge_method", "S256");
    }
    return `${app.authBase}/services/oauth2/authorize?${params.toString()}`;
  }
  params.set("scope", ZOHO_SCOPES);
  params.set("access_type", "offline");
  params.set("prompt", "consent");
  return `${app.authBase}/oauth/v2/auth?${params.toString()}`;
}

export interface CrmTokens {
  accessToken: string;
  /** Epoch ms; Salesforce does not say, so an hour is assumed (sessions last at least two). */
  expiresAt: number;
  refreshToken: string;
  /** Salesforce instance URL or Zoho API domain. */
  apiBase: string;
  /** Where refreshes go: Salesforce login host or the account's Zoho accounts server. */
  authBase: string;
  /** Salesforce: the identity URL (holds the org id). */
  identity?: string;
}

const salesforceToken = z.object({
  access_token: z.string().min(10),
  refresh_token: z.string().optional(),
  instance_url: z.url().refine((u) => u.startsWith("https://")),
  id: z.string().optional(),
});
const zohoToken = z.object({
  access_token: z.string().min(10),
  refresh_token: z.string().optional(),
  api_domain: z.string().regex(/^https:\/\/(www\.)?zohoapis\.[a-z.]+$/),
  expires_in: z.number().int().positive(),
});

async function postForm(http: CmsHttp, url: string, fields: Record<string, string>) {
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
    // Reported below by the schema check.
  }
  return { status: response.status, json };
}

/**
 * Exchanges a code (grant authorization_code) or refreshes (grant refresh_token). A refresh keeps
 * the previous refresh token when the CRM does not send a new one.
 */
export async function crmGrant(
  provider: OAuthCrm,
  http: CmsHttp,
  app: CrmApp,
  authBase: string,
  grant: { code: string; redirectUri: string; verifier?: string } | { refreshToken: string; previous: CrmTokens },
  now = Date.now(),
): Promise<CrmTokens> {
  const fields: Record<string, string> = { client_id: app.clientId, client_secret: app.clientSecret };
  if ("code" in grant) {
    Object.assign(fields, { grant_type: "authorization_code", code: grant.code, redirect_uri: grant.redirectUri });
    if (grant.verifier) fields.code_verifier = grant.verifier;
  } else Object.assign(fields, { grant_type: "refresh_token", refresh_token: grant.refreshToken });
  const path = provider === "salesforce" ? "/services/oauth2/token" : "/oauth/v2/token";
  const { status, json } = await postForm(http, `${authBase}${path}`, fields);
  const failed = (detail: string) =>
    new CrmError(`${CRM_LABEL[provider]} did not issue a token (${detail})`, status === 429 || status >= 500);
  // Zoho answers errors with HTTP 200 and {"error": "..."}.
  if (status !== 200 || (json as { error?: string } | null)?.error) throw failed(`HTTP ${status}`);
  const keep = "previous" in grant ? grant.previous : null;
  if (provider === "salesforce") {
    const t = salesforceToken.safeParse(json);
    const refreshToken = t.data?.refresh_token ?? keep?.refreshToken;
    if (!t.success || !refreshToken) throw failed("unexpected response");
    return {
      accessToken: t.data.access_token,
      expiresAt: now + 60 * 60_000,
      refreshToken,
      apiBase: t.data.instance_url.replace(/\/$/, ""),
      authBase,
      identity: t.data.id ?? keep?.identity,
    };
  }
  const t = zohoToken.safeParse(json);
  const refreshToken = t.data?.refresh_token ?? keep?.refreshToken;
  if (!t.success || !refreshToken) throw failed("unexpected response");
  return {
    accessToken: t.data.access_token,
    expiresAt: now + t.data.expires_in * 1000,
    refreshToken,
    apiBase: t.data.api_domain,
    authBase,
  };
}
