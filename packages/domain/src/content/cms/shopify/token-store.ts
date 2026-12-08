import { decryptSecret, encryptSecret } from "@acknowleg/core/secrets";
import { withTenant } from "@acknowleg/db";
import { z } from "zod";
import type { CmsHttp } from "../cms-http";
import { secretContext } from "../connection.service";
import { cmsHttp } from "../default-http";
import { ShopifyClient, ShopifyError } from "./client";
import { shopifyAppConfig } from "./oauth";
import { refreshTokens, type ShopifyTokens } from "./token-grant";

/** Refresh this long before expiry, so a request never starts with a token about to lapse. */
export const REFRESH_MARGIN_MS = 5 * 60_000;

const stored = z.object({
  v: z.literal(2),
  accessToken: z.string(),
  expiresAt: z.number(),
  refreshToken: z.string(),
  refreshExpiresAt: z.number(),
  scopes: z.array(z.string()),
});

/** Encrypts the token bundle for the connection row (bound to the organization). */
export function sealTokens(organizationId: string, tokens: ShopifyTokens): string {
  return encryptSecret(JSON.stringify({ v: 2, ...tokens }), secretContext(organizationId));
}

function openTokens(organizationId: string, secret: string): ShopifyTokens | null {
  try {
    const parsed = stored.safeParse(JSON.parse(decryptSecret(secret, secretContext(organizationId))));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const RECONNECT = "Shopify access expired or was revoked; reconnect the store from the Content page";

/**
 * An Admin API client with a live access token. When the token is near expiry it is refreshed
 * under a row lock on the connection, so concurrent jobs never refresh the same store twice
 * (Shopify rotates the refresh token on every use). A refresh token Shopify rejects clears the
 * stored pair and marks the connection for reconnection.
 */
export async function shopifyClientFor(
  organizationId: string,
  connection: { id: string; siteUrl: string; secret: string | null },
  http: CmsHttp = cmsHttp(),
  now: () => number = Date.now,
): Promise<ShopifyClient> {
  const shop = connection.siteUrl.replace(/^https:\/\//, "");
  const current = connection.secret ? openTokens(organizationId, connection.secret) : null;
  if (current && current.expiresAt - now() > REFRESH_MARGIN_MS)
    return new ShopifyClient(shop, current.accessToken, http);

  const outcome = await withTenant(organizationId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM cms_connections WHERE id = ${connection.id}::uuid FOR UPDATE`;
    const row = await tx.cmsConnection.findFirst({ where: { id: connection.id }, select: { secret: true } });
    const tokens = row?.secret ? openTokens(organizationId, row.secret) : null;
    if (!tokens) return { ok: false as const, error: RECONNECT };
    if (tokens.expiresAt - now() > REFRESH_MARGIN_MS) return { ok: true as const, tokens };
    const app = shopifyAppConfig();
    if (!app) return { ok: false as const, error: "Shopify is not configured on this server" };
    try {
      if (tokens.refreshExpiresAt <= now()) throw new ShopifyError(RECONNECT, false);
      const fresh = await refreshTokens(http, app, shop, tokens.refreshToken, now());
      await tx.cmsConnection.update({
        where: { id: connection.id },
        data: { secret: sealTokens(organizationId, fresh) },
      });
      return { ok: true as const, tokens: fresh };
    } catch (error) {
      if (!(error instanceof ShopifyError) || error.retryable) throw error;
      await tx.cmsConnection.update({
        where: { id: connection.id },
        data: { secret: null, status: "failed", statusMessage: RECONNECT },
      });
      return { ok: false as const, error: RECONNECT };
    }
  });
  if (!outcome.ok) throw new ShopifyError(outcome.error, false);
  return new ShopifyClient(shop, outcome.tokens.accessToken, http);
}
