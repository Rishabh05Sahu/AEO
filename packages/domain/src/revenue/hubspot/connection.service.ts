import { createHash, randomBytes } from "node:crypto";
import { conflict, notFound, validationFailed } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { enqueueJob, type JobQueue } from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import type { CmsHttp } from "../../content/cms/cms-http";
import { CRM_LABEL, type OAuthCrm } from "../crm-oauth/providers";
import { crmSyncJob } from "../revenue.schema";
import { exchangeCode, hubspotAppConfig, installUrl, introspect } from "./oauth";
import { sealTokens } from "./token-store";

const STATE_TTL_MS = 10 * 60_000;

/** What the signed state cookie carries between "Connect HubSpot" and the callback. */
export interface HubSpotInstallState {
  nonce: string;
  orgSlug: string;
  brandId: string;
  userId: string;
  redirectUri: string;
  issuedAt: number;
}

export const hubspotAvailable = () => hubspotAppConfig() !== null;

/** Starts "Connect HubSpot" (admins): returns HubSpot's approval URL and the state to sign. */
export async function beginHubSpotInstall(
  ctx: TenantContext,
  brandId: string,
  input: { orgSlug: string; redirectUri: string },
) {
  assertPermission(ctx, "revenue:manage");
  const app = hubspotAppConfig();
  if (!app) throw validationFailed("HubSpot is not configured on this server");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    if (!(await tx.trackingSite.findFirst({ where: { brandId } }))) {
      throw conflict("Set up tracking first: CRM emails are matched to visits through the site's identity key");
    }
  });
  const state: HubSpotInstallState = {
    nonce: randomBytes(16).toString("hex"),
    orgSlug: input.orgSlug,
    brandId,
    userId: ctx.userId,
    redirectUri: input.redirectUri,
    issuedAt: Date.now(),
  };
  return { url: installUrl({ clientId: app.clientId, redirectUri: input.redirectUri, state: state.nonce }), state };
}

/**
 * Callback: the state must match the signed cookie (same member, within 10 minutes) before the
 * code is exchanged. The token bundle is encrypted per organization; a first sync is queued.
 */
export async function completeHubSpotInstall(
  ctx: TenantContext,
  http: CmsHttp,
  queue: JobQueue,
  query: URLSearchParams,
  state: HubSpotInstallState | null,
) {
  assertPermission(ctx, "revenue:manage");
  const app = hubspotAppConfig();
  if (!app) throw validationFailed("HubSpot is not configured on this server");
  if (query.get("error")) throw validationFailed(`HubSpot: ${query.get("error_description") ?? query.get("error")}`);
  const valid =
    state !== null &&
    query.get("state") === state.nonce &&
    state.userId === ctx.userId &&
    Date.now() - state.issuedAt < STATE_TTL_MS &&
    Boolean(query.get("code"));
  if (!valid) throw validationFailed("The HubSpot connection could not be verified; start again from the Revenue page");

  const tokens = await exchangeCode(http, app, query.get("code")!, state.redirectUri);
  const { hubId, scopes } = await introspect(http, app, tokens.accessToken);
  const connection = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, state.brandId);
    const data = {
      externalAccountId: hubId,
      scopes,
      secret: sealTokens(ctx.organizationId, tokens),
      status: "ok",
      statusMessage: `Connected to HubSpot account ${hubId}; first sync queued`,
    };
    const saved = await tx.crmConnection.upsert({
      where: { brandId_provider: { brandId: state.brandId, provider: "hubspot" } },
      create: {
        ...data,
        organizationId: ctx.organizationId,
        brandId: state.brandId,
        provider: "hubspot",
        createdById: ctx.userId,
      },
      update: data,
      select: { id: true, externalAccountId: true },
    });
    await recordAudit(tx, ctx, {
      action: "revenue.crm_connected",
      targetType: "crm_connection",
      targetId: saved.id,
      metadata: {
        provider: "hubspot",
        hubId,
        scopes,
        tokenFingerprint: createHash("sha256").update(tokens.accessToken).digest("hex").slice(0, 12),
      },
    });
    return saved;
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
  return connection;
}

type Provider = OAuthCrm | "hubspot";

async function requireConnection(ctx: TenantContext, brandId: string, provider: Provider) {
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const connection = await tx.crmConnection.findFirst({ where: { brandId, provider } });
    if (!connection) throw notFound(`${CRM_LABEL[provider]} connection`);
    return connection;
  });
}

/** "Sync now": queues a full sync (deduplicated per minute). */
export async function requestCrmSync(
  ctx: TenantContext,
  queue: JobQueue,
  brandId: string,
  provider: Provider = "hubspot",
) {
  assertPermission(ctx, "revenue:manage");
  const connection = await requireConnection(ctx, brandId, provider);
  if (!connection.secret) throw conflict(`${CRM_LABEL[provider]} was disconnected; connect it again`);
  const bucket = Math.floor(Date.now() / 60_000);
  await enqueueJob(
    queue,
    crmSyncJob,
    { connectionId: connection.id },
    {
      organizationId: ctx.organizationId,
      createdById: ctx.userId,
      idempotencyKey: `${connection.id}:sync:${bucket}`,
    },
  );
}

/** Forgets the token; synced contacts and deals stay until deleted with the brand. */
export async function disconnectCrm(ctx: TenantContext, brandId: string, provider: Provider = "hubspot") {
  assertPermission(ctx, "revenue:manage");
  const connection = await requireConnection(ctx, brandId, provider);
  await withTenant(ctx.organizationId, async (tx) => {
    await tx.crmConnection.update({
      where: { id: connection.id },
      data: { secret: null, status: "disconnected", statusMessage: "Disconnected; synced data is kept" },
    });
    await recordAudit(tx, ctx, {
      action: "revenue.crm_disconnected",
      targetType: "crm_connection",
      targetId: connection.id,
      metadata: { provider },
    });
  });
}
