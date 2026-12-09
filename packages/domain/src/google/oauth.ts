import { decryptSecret, encryptSecret } from "@statwide/core/secrets";
import { z } from "zod";
import type { CmsHttp } from "../content/cms/cms-http";

/**
 * Google OAuth 2.0 (web server flow) for a brand's own Google account. Read-only scopes; offline
 * access for a refresh token. GA4 will be added with incremental authorization
 * (include_granted_scopes), so connecting Search Console now does not need redoing later.
 */
export const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const SEARCH_CONSOLE_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
export const ANALYTICS_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
/** What a "Connect" click asks Google for: Search Console (Prompts) or GA4 (Results). */
export type GoogleProduct = "search" | "analytics";
export const PRODUCT_SCOPE: Record<GoogleProduct, string> = {
  search: SEARCH_CONSOLE_SCOPE,
  analytics: ANALYTICS_SCOPE,
};

export class GoogleError extends Error {
  override readonly name = "GoogleError";
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status: number | null = null,
  ) {
    super(message);
  }
}

export interface GoogleAppConfig {
  clientId: string;
  clientSecret: string;
}

export function googleAppConfig(env = process.env): GoogleAppConfig | null {
  const clientId = env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function googleAuthorizeUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  product: GoogleProduct;
}) {
  const params = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: PRODUCT_SCOPE[input.product],
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state: input.state,
  });
  return `${GOOGLE_AUTHORIZE_URL}?${params.toString()}`;
}

export interface GoogleTokens {
  accessToken: string;
  /** Epoch ms. */
  expiresAt: number;
  refreshToken: string;
}

const tokenSchema = z.object({
  access_token: z.string().min(10),
  expires_in: z.number().int().positive(),
  refresh_token: z.string().min(10).optional(),
  scope: z.string().optional(),
});

async function tokenRequest(http: CmsHttp, fields: Record<string, string>) {
  let response;
  try {
    response = await http({
      url: GOOGLE_TOKEN_URL,
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams(fields).toString(),
    });
  } catch (error) {
    throw new GoogleError(`Could not reach Google: ${(error as Error).message}`, true);
  }
  let json: unknown = null;
  try {
    json = JSON.parse(response.body);
  } catch {
    // Reported below.
  }
  const parsed = tokenSchema.safeParse(json);
  if (response.status !== 200 || !parsed.success) {
    // invalid_grant: the refresh token was revoked or expired; the user must connect again.
    const retryable = response.status === 429 || response.status >= 500;
    throw new GoogleError(`Google did not issue a token (HTTP ${response.status})`, retryable, response.status);
  }
  return parsed.data;
}

/** Exchanges the callback code; Google returns a refresh token because of prompt=consent. */
export async function exchangeGoogleCode(
  http: CmsHttp,
  app: GoogleAppConfig,
  code: string,
  redirectUri: string,
  now = Date.now(),
): Promise<GoogleTokens & { scopes: string[] }> {
  const t = await tokenRequest(http, {
    grant_type: "authorization_code",
    client_id: app.clientId,
    client_secret: app.clientSecret,
    redirect_uri: redirectUri,
    code,
  });
  if (!t.refresh_token) throw new GoogleError("Google did not grant offline access; connect again", false);
  return {
    accessToken: t.access_token,
    expiresAt: now + t.expires_in * 1000,
    refreshToken: t.refresh_token,
    scopes: (t.scope ?? "").split(" ").filter(Boolean),
  };
}

/** Refreshes the access token; Google usually keeps the same refresh token. */
export async function refreshGoogleTokens(
  http: CmsHttp,
  app: GoogleAppConfig,
  refreshToken: string,
  now = Date.now(),
): Promise<GoogleTokens> {
  const t = await tokenRequest(http, {
    grant_type: "refresh_token",
    client_id: app.clientId,
    client_secret: app.clientSecret,
    refresh_token: refreshToken,
  });
  return {
    accessToken: t.access_token,
    expiresAt: now + t.expires_in * 1000,
    refreshToken: t.refresh_token ?? refreshToken,
  };
}

const context = (organizationId: string) => `google:${organizationId}`;
const stored = z.object({ v: z.literal(1), accessToken: z.string(), expiresAt: z.number(), refreshToken: z.string() });

export const sealGoogleTokens = (organizationId: string, tokens: GoogleTokens) =>
  encryptSecret(JSON.stringify({ v: 1, ...tokens }), context(organizationId));

export function openGoogleTokens(organizationId: string, secret: string): GoogleTokens | null {
  try {
    const parsed = stored.safeParse(JSON.parse(decryptSecret(secret, context(organizationId))));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
