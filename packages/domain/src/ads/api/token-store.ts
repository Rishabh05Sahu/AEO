import { decryptSecret, encryptSecret } from "@statwide/core/secrets";
import { withTenant } from "@statwide/db";
import { z } from "zod";
import type { CmsHttp } from "../../content/cms/cms-http";
import { cmsHttp } from "../../content/cms/default-http";
import {
  AdsApiError,
  spendAppConfig,
  spendGrant,
  SPEND_LABEL,
  type SpendPlatform,
  type SpendTokens,
} from "./providers";

const MARGIN_MS = 5 * 60_000;
const context = (organizationId: string) => `ads:${organizationId}`;
const stored = z.object({
  v: z.literal(1),
  accessToken: z.string(),
  expiresAt: z.number(),
  refreshToken: z.string().nullable(),
});

export function sealSpendTokens(organizationId: string, tokens: SpendTokens): string {
  return encryptSecret(JSON.stringify({ v: 1, ...tokens }), context(organizationId));
}

function open(organizationId: string, secret: string): SpendTokens | null {
  try {
    const parsed = stored.safeParse(JSON.parse(decryptSecret(secret, context(organizationId))));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** An access token for a Google Ads / LinkedIn connection, refreshed under a row lock when near expiry. */
export async function spendTokenFor(
  platform: SpendPlatform,
  organizationId: string,
  connectionId: string,
  http: CmsHttp = cmsHttp(),
  now: () => number = Date.now,
): Promise<string> {
  const reconnect = `${SPEND_LABEL[platform]} access expired or was revoked; connect it again on the Ads tab`;
  const outcome = await withTenant(organizationId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM ad_platform_connections WHERE id = ${connectionId}::uuid FOR UPDATE`;
    const row = await tx.adPlatformConnection.findFirst({ where: { id: connectionId }, select: { secret: true } });
    const tokens = row?.secret ? open(organizationId, row.secret) : null;
    if (!tokens) return { ok: false as const };
    if (tokens.expiresAt - now() > MARGIN_MS) return { ok: true as const, token: tokens.accessToken };
    const app = spendAppConfig(platform);
    const fail = () =>
      tx.adPlatformConnection.update({
        where: { id: connectionId },
        data: { secret: null, status: "failed", statusMessage: reconnect },
      });
    if (!app || !tokens.refreshToken) {
      await fail();
      return { ok: false as const };
    }
    try {
      const fresh = await spendGrant(platform, http, app, { refreshToken: tokens.refreshToken }, now());
      await tx.adPlatformConnection.update({
        where: { id: connectionId },
        data: { secret: sealSpendTokens(organizationId, fresh) },
      });
      return { ok: true as const, token: fresh.accessToken };
    } catch (error) {
      if (!(error instanceof AdsApiError) || error.retryable) throw error;
      await fail();
      return { ok: false as const };
    }
  });
  if (!outcome.ok) throw new AdsApiError(reconnect, false);
  return outcome.token;
}
