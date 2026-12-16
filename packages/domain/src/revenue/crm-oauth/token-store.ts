import { decryptSecret, encryptSecret } from "@statwide/core/secrets";
import { withTenant } from "@statwide/db";
import { z } from "zod";
import type { CmsHttp } from "../../content/cms/cms-http";
import { cmsHttp } from "../../content/cms/default-http";
import { CRM_LABEL, crmAppConfig, CrmError, crmGrant, type CrmTokens, type OAuthCrm } from "./providers";

const REFRESH_MARGIN_MS = 5 * 60_000;
const context = (organizationId: string) => `crm:${organizationId}`;
const stored = z.object({
  v: z.literal(2),
  accessToken: z.string(),
  expiresAt: z.number(),
  refreshToken: z.string(),
  apiBase: z.string(),
  authBase: z.string(),
  identity: z.string().optional(),
});

export function sealCrmTokens(organizationId: string, tokens: CrmTokens): string {
  return encryptSecret(JSON.stringify({ v: 2, ...tokens }), context(organizationId));
}

function open(organizationId: string, secret: string): CrmTokens | null {
  try {
    const parsed = stored.safeParse(JSON.parse(decryptSecret(secret, context(organizationId))));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** A caller for one CRM's REST API with a live token (Bearer for Salesforce, Zoho-oauthtoken for Zoho). */
export interface CrmApi {
  base: string;
  get<T>(pathOrUrl: string, schema: z.ZodType<T>): Promise<T | null>;
}

/**
 * Live access for a connection; near expiry the token is refreshed under a row lock. A refused
 * refresh clears the credential and asks for reconnection, as for HubSpot.
 */
export async function crmApiFor(
  provider: OAuthCrm,
  organizationId: string,
  connectionId: string,
  http: CmsHttp = cmsHttp(),
  now: () => number = Date.now,
): Promise<CrmApi> {
  const reconnect = `${CRM_LABEL[provider]} access was revoked or expired; connect it again from the Revenue page`;
  const outcome = await withTenant(organizationId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM crm_connections WHERE id = ${connectionId}::uuid FOR UPDATE`;
    const row = await tx.crmConnection.findFirst({ where: { id: connectionId }, select: { secret: true } });
    const tokens = row?.secret ? open(organizationId, row.secret) : null;
    if (!tokens) return { ok: false as const, error: reconnect };
    if (tokens.expiresAt - now() > REFRESH_MARGIN_MS) return { ok: true as const, tokens };
    const app = crmAppConfig(provider);
    if (!app) return { ok: false as const, error: `${CRM_LABEL[provider]} is not configured on this server` };
    try {
      const fresh = await crmGrant(
        provider,
        http,
        app,
        tokens.authBase,
        { refreshToken: tokens.refreshToken, previous: tokens },
        now(),
      );
      await tx.crmConnection.update({
        where: { id: connectionId },
        data: { secret: sealCrmTokens(organizationId, fresh) },
      });
      return { ok: true as const, tokens: fresh };
    } catch (error) {
      if (!(error instanceof CrmError) || error.retryable) throw error;
      await tx.crmConnection.update({
        where: { id: connectionId },
        data: { secret: null, status: "failed", statusMessage: reconnect },
      });
      return { ok: false as const, error: reconnect };
    }
  });
  if (!outcome.ok) throw new CrmError(outcome.error, false);
  const { accessToken, apiBase } = outcome.tokens;
  const auth = provider === "salesforce" ? `Bearer ${accessToken}` : `Zoho-oauthtoken ${accessToken}`;
  return {
    base: apiBase,
    async get(pathOrUrl, schema) {
      // Only this connection's own API host is ever called with the token.
      const url = pathOrUrl.startsWith("/") ? `${apiBase}${pathOrUrl}` : pathOrUrl;
      if (new URL(url).origin !== new URL(apiBase).origin) throw new CrmError("Unexpected API host", false);
      const response = await http({ url, method: "GET", headers: { authorization: auth, accept: "application/json" } });
      if (response.status === 204) return null;
      if (response.status === 401) throw new CrmError(reconnect, false);
      if (response.status < 200 || response.status >= 300)
        throw new CrmError(
          `${CRM_LABEL[provider]} API error (HTTP ${response.status})`,
          response.status === 429 || response.status >= 500,
        );
      const parsed = schema.safeParse(JSON.parse(response.body));
      if (!parsed.success) throw new CrmError(`${CRM_LABEL[provider]} returned an unexpected response`, false);
      return parsed.data;
    },
  };
}
