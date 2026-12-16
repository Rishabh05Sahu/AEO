import { z } from "zod";
import type { CmsHttp } from "../../content/cms/cms-http";

/**
 * C3.1 / C3.4: read-only spend from Google Ads and LinkedIn Ads (replaces report uploads for
 * linked accounts). Google Ads needs a developer token (Basic access) besides the OAuth client;
 * LinkedIn needs the Advertising API product (r_ads, r_ads_reporting) on the app.
 */
export const SPEND_PLATFORMS = ["google_ads", "linkedin"] as const;
export type SpendPlatform = (typeof SPEND_PLATFORMS)[number];
export const SPEND_LABEL: Record<SpendPlatform, string> = { google_ads: "Google Ads", linkedin: "LinkedIn Ads" };
export const GOOGLE_ADS_API = "https://googleads.googleapis.com/v21";
export const LINKEDIN_API = "https://api.linkedin.com/rest";
/** LinkedIn's versioned API (YYYYMM); versions are supported for about a year. */
export const LINKEDIN_VERSION = "202511";

export class AdsApiError extends Error {
  override readonly name = "AdsApiError";
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export interface SpendApp {
  clientId: string;
  clientSecret: string;
  /** Google Ads developer token; optional manager (MCC) id sent as login-customer-id. */
  developerToken?: string;
  loginCustomerId?: string;
}

export function spendAppConfig(platform: SpendPlatform, env = process.env): SpendApp | null {
  if (platform === "google_ads") {
    const clientId = env.GOOGLE_OAUTH_CLIENT_ID?.trim();
    const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
    const developerToken = env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim();
    if (!clientId || !clientSecret || !developerToken) return null;
    const login = env.GOOGLE_ADS_LOGIN_CUSTOMER_ID?.replace(/\D/g, "");
    return { clientId, clientSecret, developerToken, ...(login ? { loginCustomerId: login } : {}) };
  }
  const clientId = env.LINKEDIN_CLIENT_ID?.trim();
  const clientSecret = env.LINKEDIN_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function spendAuthorizeUrl(
  platform: SpendPlatform,
  app: SpendApp,
  input: { redirectUri: string; state: string },
) {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: app.clientId,
    redirect_uri: input.redirectUri,
    state: input.state,
  });
  if (platform === "google_ads") {
    params.set("scope", "https://www.googleapis.com/auth/adwords");
    params.set("access_type", "offline");
    params.set("prompt", "consent");
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }
  params.set("scope", "r_ads r_ads_reporting");
  return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
}

export interface SpendTokens {
  accessToken: string;
  /** Epoch ms. */
  expiresAt: number;
  /** Google always; LinkedIn only for apps with refresh tokens enabled (then reconnect when expired). */
  refreshToken: string | null;
}

const tokenSchema = z.object({
  access_token: z.string().min(10),
  expires_in: z.number().int().positive(),
  refresh_token: z.string().optional(),
});

export async function spendGrant(
  platform: SpendPlatform,
  http: CmsHttp,
  app: SpendApp,
  grant: { code: string; redirectUri: string } | { refreshToken: string },
  now = Date.now(),
): Promise<SpendTokens> {
  const fields: Record<string, string> = { client_id: app.clientId, client_secret: app.clientSecret };
  if ("code" in grant)
    Object.assign(fields, { grant_type: "authorization_code", code: grant.code, redirect_uri: grant.redirectUri });
  else Object.assign(fields, { grant_type: "refresh_token", refresh_token: grant.refreshToken });
  const url =
    platform === "google_ads" ? "https://oauth2.googleapis.com/token" : "https://www.linkedin.com/oauth/v2/accessToken";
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
    // Reported below.
  }
  const parsed = tokenSchema.safeParse(json);
  if (response.status !== 200 || !parsed.success)
    throw new AdsApiError(
      `${SPEND_LABEL[platform]} did not issue a token (HTTP ${response.status})`,
      response.status === 429 || response.status >= 500,
    );
  return {
    accessToken: parsed.data.access_token,
    expiresAt: now + parsed.data.expires_in * 1000,
    refreshToken: parsed.data.refresh_token ?? ("refreshToken" in grant ? grant.refreshToken : null),
  };
}
