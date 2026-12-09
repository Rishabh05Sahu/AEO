import { z } from "zod";
import type { CmsHttp } from "../cms-http";
import { ShopifyError } from "./client";
import { SHOPIFY_OPTIONAL_SCOPES, SHOPIFY_SCOPES, type ShopifyAppConfig } from "./oauth";

/**
 * Expiring offline tokens (required by Shopify since 2026): the access token lives about an hour
 * and is renewed with a refresh token (about 90 days) that rotates on every refresh.
 */
export interface ShopifyTokens {
  accessToken: string;
  /** Epoch ms when the access token stops working. */
  expiresAt: number;
  refreshToken: string;
  /** Epoch ms when the refresh token stops working; after that the merchant must reconnect. */
  refreshExpiresAt: number;
  scopes: string[];
}

const grantSchema = z.object({
  access_token: z.string().min(10),
  scope: z.string(),
  expires_in: z.number().int().positive(),
  refresh_token: z.string().min(10),
  refresh_token_expires_in: z.number().int().positive(),
});

async function grant(http: CmsHttp, shop: string, fields: Record<string, string>, now: number) {
  const response = await http({
    url: `https://${shop}/admin/oauth/access_token`,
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
  const parsed = grantSchema.safeParse(json);
  if (response.status !== 200 || !parsed.success) {
    const transient = response.status === 429 || response.status >= 500;
    throw new ShopifyError(`Shopify did not issue a token (HTTP ${response.status})`, transient);
  }
  const t = parsed.data;
  return {
    accessToken: t.access_token,
    expiresAt: now + t.expires_in * 1000,
    refreshToken: t.refresh_token,
    refreshExpiresAt: now + t.refresh_token_expires_in * 1000,
    scopes: t.scope.split(",").map((s) => s.trim()),
  } satisfies ShopifyTokens;
}

/** Exchanges the authorization code for an expiring offline token and checks the granted scopes. */
export async function exchangeCode(http: CmsHttp, app: ShopifyAppConfig, shop: string, code: string, now = Date.now()) {
  const tokens = await grant(
    http,
    shop,
    { client_id: app.clientId, client_secret: app.clientSecret, code, expiring: "1" },
    now,
  );
  const missing = SHOPIFY_SCOPES.filter(
    (s) =>
      !SHOPIFY_OPTIONAL_SCOPES.includes(s) &&
      !tokens.scopes.includes(s) &&
      !tokens.scopes.includes(s.replace("read_", "write_")),
  );
  if (missing.length) throw new ShopifyError(`Shopify did not grant: ${missing.join(", ")}`, false);
  return tokens;
}

/** Trades the refresh token for a new access token and a new (rotated) refresh token. */
export function refreshTokens(
  http: CmsHttp,
  app: ShopifyAppConfig,
  shop: string,
  refreshToken: string,
  now = Date.now(),
) {
  return grant(
    http,
    shop,
    {
      client_id: app.clientId,
      client_secret: app.clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    },
    now,
  );
}
