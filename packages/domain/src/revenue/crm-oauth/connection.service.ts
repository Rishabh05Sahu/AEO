import { createHash, randomBytes } from "node:crypto";
import { conflict, validationFailed } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { enqueueJob, type JobQueue } from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import type { CmsHttp } from "../../content/cms/cms-http";
import { crmSyncJob } from "../revenue.schema";
import {
  CRM_LABEL,
  crmAppConfig,
  crmAuthorizeUrl,
  crmGrant,
  OAUTH_CRMS,
  pkcePair,
  zohoAccountsServer,
  type OAuthCrm,
} from "./providers";
import { salesforceOrgId, zohoOrg } from "./records";
import { crmApiFor, sealCrmTokens } from "./token-store";

const STATE_TTL_MS = 10 * 60_000;

/** Carried in the signed state cookie between "Connect" and the callback. */
export interface CrmInstallState {
  provider: OAuthCrm;
  nonce: string;
  orgSlug: string;
  brandId: string;
  userId: string;
  redirectUri: string;
  issuedAt: number;
  /** Salesforce PKCE verifier. */
  verifier?: string;
}

export const isOAuthCrm = (value: string): value is OAuthCrm => (OAUTH_CRMS as readonly string[]).includes(value);
export const crmAvailable = (provider: OAuthCrm) => crmAppConfig(provider) !== null;

/** C3.2 "Connect Salesforce / Zoho CRM" (admins with customer-data rights). */
export async function beginCrmInstall(
  ctx: TenantContext,
  provider: OAuthCrm,
  brandId: string,
  input: { orgSlug: string; redirectUri: string },
) {
  assertPermission(ctx, "revenue:manage");
  const app = crmAppConfig(provider);
  if (!app) throw validationFailed(`${CRM_LABEL[provider]} is not configured on this server`);
  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    if (!(await tx.trackingSite.findFirst({ where: { brandId } })))
      throw conflict("Set up tracking first: CRM emails are matched to visits through the site's identity key");
  });
  const pkce = provider === "salesforce" ? pkcePair() : null;
  const state: CrmInstallState = {
    provider,
    nonce: randomBytes(16).toString("hex"),
    orgSlug: input.orgSlug,
    brandId,
    userId: ctx.userId,
    redirectUri: input.redirectUri,
    issuedAt: Date.now(),
    ...(pkce ? { verifier: pkce.verifier } : {}),
  };
  const url = crmAuthorizeUrl(provider, app, {
    redirectUri: input.redirectUri,
    state: state.nonce,
    ...(pkce ? { codeChallenge: pkce.challenge } : {}),
  });
  return { url, state };
}

/**
 * Callback: state, member and age must match before the code is exchanged; tokens are sealed per
 * organization and a first sync is queued. Re-connecting the same brand replaces the token.
 */
export async function completeCrmInstall(
  ctx: TenantContext,
  http: CmsHttp,
  queue: JobQueue,
  query: URLSearchParams,
  state: CrmInstallState | null,
) {
  assertPermission(ctx, "revenue:manage");
  const provider = state?.provider;
  if (!provider || !isOAuthCrm(provider))
    throw validationFailed("The CRM connection could not be verified; start again");
  const label = CRM_LABEL[provider];
  const app = crmAppConfig(provider);
  if (!app) throw validationFailed(`${label} is not configured on this server`);
  if (query.get("error")) throw validationFailed(`${label}: ${query.get("error_description") ?? query.get("error")}`);
  const valid =
    query.get("state") === state.nonce &&
    state.userId === ctx.userId &&
    Date.now() - state.issuedAt < STATE_TTL_MS &&
    Boolean(query.get("code"));
  if (!valid)
    throw validationFailed(`The ${label} connection could not be verified; start again from the Revenue page`);

  const authBase = provider === "zoho" ? zohoAccountsServer(query.get("accounts-server"), app.authBase) : app.authBase;
  const tokens = await crmGrant(provider, http, app, authBase, {
    code: query.get("code")!,
    redirectUri: state.redirectUri,
    ...(state.verifier ? { verifier: state.verifier } : {}),
  });
  const connection = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, state.brandId);
    const data = {
      externalAccountId: "pending",
      scopes: [],
      secret: sealCrmTokens(ctx.organizationId, tokens),
      status: "ok",
      statusMessage: `Connected to ${label}; first sync queued`,
    };
    return tx.crmConnection.upsert({
      where: { brandId_provider: { brandId: state.brandId, provider } },
      create: {
        ...data,
        organizationId: ctx.organizationId,
        brandId: state.brandId,
        provider,
        createdById: ctx.userId,
      },
      update: data,
      select: { id: true },
    });
  });
  // The account id comes from the CRM itself (Salesforce: the identity URL; Zoho: the org API).
  const accountId =
    provider === "salesforce"
      ? salesforceOrgId(tokens.identity)
      : (await zohoOrg(await crmApiFor(provider, ctx.organizationId, connection.id, http))).id;
  await withTenant(ctx.organizationId, async (tx) => {
    await tx.crmConnection.update({
      where: { id: connection.id },
      data: { externalAccountId: accountId ?? "unknown" },
    });
    await recordAudit(tx, ctx, {
      action: "revenue.crm_connected",
      targetType: "crm_connection",
      targetId: connection.id,
      metadata: {
        provider,
        accountId,
        tokenFingerprint: createHash("sha256").update(tokens.accessToken).digest("hex").slice(0, 12),
      },
    });
  });
  await enqueueJob(
    queue,
    crmSyncJob,
    { connectionId: connection.id },
    {
      organizationId: ctx.organizationId,
      createdById: ctx.userId,
      idempotencyKey: `${connection.id}:connect:${state.nonce}`,
    },
  );
  return { id: connection.id, externalAccountId: accountId };
}
