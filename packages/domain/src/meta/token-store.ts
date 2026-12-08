import { decryptSecret, encryptSecret } from "@acknowleg/core/secrets";
import { withTenant } from "@acknowleg/db";
import { z } from "zod";
import type { CmsHttp } from "../content/cms/cms-http";
import { cmsHttp } from "../content/cms/default-http";
import { MetaError, MetaGraph } from "./graph";
import type { MetaTokens } from "./oauth";

const userContext = (organizationId: string) => `meta:${organizationId}`;
const pageContext = (organizationId: string) => `meta-page:${organizationId}`;
const stored = z.object({ v: z.literal(1), accessToken: z.string(), expiresAt: z.number() });
const RECONNECT = "Meta access expired or was revoked; connect Meta again from the Ads tab";

export const sealMetaTokens = (organizationId: string, tokens: MetaTokens) =>
  encryptSecret(JSON.stringify({ v: 1, ...tokens }), userContext(organizationId));
export const sealPageToken = (organizationId: string, token: string) =>
  encryptSecret(token, pageContext(organizationId));

function open(organizationId: string, secret: string): MetaTokens | null {
  try {
    const parsed = stored.safeParse(JSON.parse(decryptSecret(secret, userContext(organizationId))));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * A Graph client for the connection's user token. Expired or unreadable tokens mark the
 * connection for reconnection (long-lived tokens cannot be refreshed without the user).
 */
export async function metaGraphFor(
  organizationId: string,
  connectionId: string,
  http: CmsHttp = cmsHttp(),
  now = Date.now(),
): Promise<MetaGraph> {
  const tokens = await withTenant(organizationId, async (tx) => {
    const row = await tx.adPlatformConnection.findFirst({ where: { id: connectionId }, select: { secret: true } });
    const opened = row?.secret ? open(organizationId, row.secret) : null;
    if (!opened || opened.expiresAt <= now) {
      await tx.adPlatformConnection.updateMany({
        where: { id: connectionId },
        data: { status: "failed", statusMessage: RECONNECT },
      });
      return null;
    }
    return opened;
  });
  if (!tokens) throw new MetaError(RECONNECT, false);
  return new MetaGraph(tokens.accessToken, http);
}

/** A Graph client for the subscribed page's token (Lead Ads). */
export async function metaPageGraphFor(organizationId: string, connectionId: string, http: CmsHttp = cmsHttp()) {
  const row = await withTenant(organizationId, (tx) =>
    tx.adPlatformConnection.findFirst({ where: { id: connectionId }, select: { pageSecret: true } }),
  );
  const token = (() => {
    try {
      return row?.pageSecret ? decryptSecret(row.pageSecret, pageContext(organizationId)) : null;
    } catch {
      return null;
    }
  })();
  if (!token) throw new MetaError("The Facebook page for Lead Ads is not connected", false);
  return new MetaGraph(token, http);
}

/** Marks a connection failed with a reason (used when Meta refuses for good). */
export async function markMetaFailed(organizationId: string, connectionId: string, message: string) {
  await withTenant(organizationId, (tx) =>
    tx.adPlatformConnection.updateMany({
      where: { id: connectionId },
      data: { status: "failed", statusMessage: message },
    }),
  );
}
