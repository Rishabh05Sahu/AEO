import { z } from "zod";
import type { CmsHttp } from "../content/cms/cms-http";
import { graphUrl, MetaError, metaGraphVersion, type MetaGraph } from "./graph";

/**
 * Facebook Login for the brand's admin. ads_read: spend sync; ads_management: budget changes,
 * Conversions API and custom audiences; leads_retrieval + pages_*: Lead Ads (META-05);
 * business_management: ad accounts owned through Business Manager.
 */
export const META_SCOPES = [
  "ads_read",
  "ads_management",
  "business_management",
  "leads_retrieval",
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_metadata",
] as const;

export interface MetaAppConfig {
  appId: string;
  appSecret: string;
}

export function metaAppConfig(env = process.env): MetaAppConfig | null {
  const appId = env.META_APP_ID?.trim();
  const appSecret = env.META_APP_SECRET?.trim();
  return appId && appSecret ? { appId, appSecret } : null;
}

/**
 * Facebook Login for Business apps ask for permissions through a login configuration
 * (META_LOGIN_CONFIG_ID, created under Facebook Login for Business → Configurations); classic
 * Facebook Login apps use the scope list.
 */
export function metaInstallUrl(
  input: { appId: string; redirectUri: string; state: string },
  env = process.env,
): string {
  const configId = env.META_LOGIN_CONFIG_ID?.trim();
  const params = new URLSearchParams({
    client_id: input.appId,
    redirect_uri: input.redirectUri,
    state: input.state,
    ...(configId ? { config_id: configId, override_default_response_type: "true" } : { scope: META_SCOPES.join(",") }),
    response_type: "code",
  });
  return `https://www.facebook.com/${metaGraphVersion()}/dialog/oauth?${params.toString()}`;
}

export interface MetaTokens {
  accessToken: string;
  /** Epoch ms; long-lived user tokens last about 60 days. */
  expiresAt: number;
}

const tokenSchema = z.object({ access_token: z.string().min(10), expires_in: z.number().int().positive().optional() });

async function tokenRequest(http: CmsHttp, params: Record<string, string>) {
  const query = new URLSearchParams(params).toString();
  const response = await http({ url: graphUrl(`/oauth/access_token?${query}`), method: "GET", headers: {} }).catch(
    (error: unknown) => {
      throw new MetaError(`Could not reach Meta: ${(error as Error).message}`, true);
    },
  );
  let json: unknown = null;
  try {
    json = JSON.parse(response.body);
  } catch {
    // Reported below.
  }
  const parsed = tokenSchema.safeParse(json);
  if (response.status !== 200 || !parsed.success)
    throw new MetaError(`Meta refused the login (HTTP ${response.status})`, response.status >= 500);
  return parsed.data;
}

/** Code → short-lived token → long-lived token (about 60 days). */
export async function exchangeMetaCode(
  http: CmsHttp,
  app: MetaAppConfig,
  code: string,
  redirectUri: string,
  now = Date.now(),
): Promise<MetaTokens> {
  const short = await tokenRequest(http, {
    client_id: app.appId,
    client_secret: app.appSecret,
    redirect_uri: redirectUri,
    code,
  });
  const long = await tokenRequest(http, {
    grant_type: "fb_exchange_token",
    client_id: app.appId,
    client_secret: app.appSecret,
    fb_exchange_token: short.access_token,
  });
  return { accessToken: long.access_token, expiresAt: now + (long.expires_in ?? 60 * 24 * 3600) * 1000 };
}

/** The Meta user behind a token and the permissions they granted. */
export async function describeMetaUser(graph: MetaGraph) {
  const me = await graph.get("/me?fields=id,name", z.object({ id: z.string(), name: z.string().optional() }));
  const permissions = await graph.get(
    "/me/permissions",
    z.object({ data: z.array(z.object({ permission: z.string(), status: z.string() })) }),
  );
  return {
    id: me.id,
    name: me.name ?? null,
    scopes: permissions.data.filter((p) => p.status === "granted").map((p) => p.permission),
  };
}
