import { decryptSecret, encryptSecret } from "@acknowleg/core/secrets";
import { withTenant } from "@acknowleg/db";
import { z } from "zod";
import type { CmsHttp } from "../../content/cms/cms-http";
import { cmsHttp } from "../../content/cms/default-http";
import { HubSpotClient, HubSpotError } from "./client";
import { hubspotAppConfig, refreshTokens, type HubSpotTokens } from "./oauth";

/** Refresh this long before expiry (tokens last 30 minutes). */
export const REFRESH_MARGIN_MS = 5 * 60_000;
const context = (organizationId: string) => `crm:${organizationId}`;

const stored = z.object({ v: z.literal(1), accessToken: z.string(), expiresAt: z.number(), refreshToken: z.string() });

export function sealTokens(organizationId: string, tokens: HubSpotTokens): string {
  return encryptSecret(JSON.stringify({ v: 1, ...tokens }), context(organizationId));
}

function openTokens(organizationId: string, secret: string): HubSpotTokens | null {
  try {
    const parsed = stored.safeParse(JSON.parse(decryptSecret(secret, context(organizationId))));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const RECONNECT = "HubSpot access was revoked or expired; connect HubSpot again from the Revenue page";

/**
 * A client with a live access token; near expiry it refreshes under a row lock on the connection,
 * so concurrent syncs never race. A rejected refresh token clears the credential and marks the
 * connection for reconnection.
 */
export async function hubspotClientFor(
  organizationId: string,
  connectionId: string,
  http: CmsHttp = cmsHttp(),
  now: () => number = Date.now,
): Promise<HubSpotClient> {
  const outcome = await withTenant(organizationId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM crm_connections WHERE id = ${connectionId}::uuid FOR UPDATE`;
    const row = await tx.crmConnection.findFirst({ where: { id: connectionId }, select: { secret: true } });
    const tokens = row?.secret ? openTokens(organizationId, row.secret) : null;
    if (!tokens) return { ok: false as const, error: RECONNECT };
    if (tokens.expiresAt - now() > REFRESH_MARGIN_MS) return { ok: true as const, tokens };
    const app = hubspotAppConfig();
    if (!app) return { ok: false as const, error: "HubSpot is not configured on this server" };
    try {
      const fresh = await refreshTokens(http, app, tokens.refreshToken, now());
      await tx.crmConnection.update({
        where: { id: connectionId },
        data: { secret: sealTokens(organizationId, fresh) },
      });
      return { ok: true as const, tokens: fresh };
    } catch (error) {
      if (!(error instanceof HubSpotError) || error.retryable) throw error;
      await tx.crmConnection.update({
        where: { id: connectionId },
        data: { secret: null, status: "failed", statusMessage: RECONNECT },
      });
      return { ok: false as const, error: RECONNECT };
    }
  });
  if (!outcome.ok) throw new HubSpotError(outcome.error, false);
  return new HubSpotClient(outcome.tokens.accessToken, http);
}
