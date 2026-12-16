import { randomBytes } from "node:crypto";
import { conflict, isUuid, notFound, validationFailed } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { enqueueJob, type JobQueue } from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import type { CmsHttp } from "../content/cms/cms-http";
import { MetaError, MetaGraph } from "./graph";
import { metaSyncJob } from "./meta.schema";
import { describeMetaUser, exchangeMetaCode, metaAppConfig, metaInstallUrl } from "./oauth";
import { metaGraphFor, sealMetaTokens } from "./token-store";

const STATE_TTL_MS = 10 * 60_000;

export interface MetaInstallState {
  nonce: string;
  orgSlug: string;
  brandId: string;
  userId: string;
  redirectUri: string;
  issuedAt: number;
}

export const metaAvailable = () => metaAppConfig() !== null;

export async function requireConnection(ctx: TenantContext, brandId: string) {
  if (!isUuid(brandId)) throw notFound("Brand");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const connection = await tx.adPlatformConnection.findFirst({ where: { brandId, platform: "meta" } });
    if (!connection?.secret) throw notFound("Meta connection");
    return connection;
  });
}

/** Starts "Connect Meta" (admins): the Facebook Login URL and the state to sign into a cookie. */
export async function beginMetaInstall(
  ctx: TenantContext,
  brandId: string,
  input: { orgSlug: string; redirectUri: string },
) {
  assertPermission(ctx, "integration:manage");
  const app = metaAppConfig();
  if (!app) throw validationFailed("Meta is not configured on this server (META_APP_ID and META_APP_SECRET)");
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const state: MetaInstallState = {
    nonce: randomBytes(16).toString("hex"),
    orgSlug: input.orgSlug,
    brandId,
    userId: ctx.userId,
    redirectUri: input.redirectUri,
    issuedAt: Date.now(),
  };
  return { url: metaInstallUrl({ appId: app.appId, redirectUri: input.redirectUri, state: state.nonce }), state };
}

/** Callback: same member, matching nonce, within 10 minutes; then the token is stored encrypted. */
export async function completeMetaInstall(
  ctx: TenantContext,
  http: CmsHttp,
  query: URLSearchParams,
  state: MetaInstallState | null,
) {
  assertPermission(ctx, "integration:manage");
  const app = metaAppConfig();
  if (!app) throw validationFailed("Meta is not configured on this server");
  if (query.get("error")) throw validationFailed(`Meta: ${query.get("error_description") ?? query.get("error")}`);
  const valid =
    state !== null &&
    query.get("state") === state.nonce &&
    state.userId === ctx.userId &&
    Date.now() - state.issuedAt < STATE_TTL_MS &&
    Boolean(query.get("code"));
  if (!valid) throw validationFailed("The Meta connection could not be verified; start again from the Ads tab");

  const tokens = await exchangeMetaCode(http, app, query.get("code")!, state.redirectUri);
  const user = await describeMetaUser(new MetaGraph(tokens.accessToken, http));
  if (!user.scopes.includes("ads_read")) throw validationFailed("Meta did not grant access to ad accounts (ads_read)");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, state.brandId);
    const data = {
      externalUserId: user.id,
      externalUserName: user.name,
      scopes: user.scopes,
      secret: sealMetaTokens(ctx.organizationId, tokens),
      status: "ok",
      statusMessage: `Connected as ${user.name ?? user.id}`,
    };
    const saved = await tx.adPlatformConnection.upsert({
      where: { brandId_platform: { brandId: state.brandId, platform: "meta" } },
      create: {
        ...data,
        organizationId: ctx.organizationId,
        brandId: state.brandId,
        platform: "meta",
        createdById: ctx.userId,
      },
      update: data,
      select: { id: true },
    });
    await recordAudit(tx, ctx, {
      action: "ads.meta_connected",
      targetType: "ad_platform_connection",
      targetId: saved.id,
      metadata: { metaUserId: user.id, scopes: user.scopes },
    });
    return saved;
  });
}

const adAccountSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  currency: z.string(),
  account_status: z.number().optional(),
});
const pageSchema = z.object({ id: z.string(), name: z.string().optional(), access_token: z.string().optional() });

/** The brand's Meta connection, linked accounts, and what the Meta user can link (read live). */
export async function getMetaOverview(ctx: TenantContext, brandId: string, http?: CmsHttp) {
  assertPermission(ctx, "ads:write");
  if (!isUuid(brandId)) throw notFound("Brand");
  const loaded = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const connection = await tx.adPlatformConnection.findFirst({
      where: { brandId, platform: "meta" },
      select: {
        id: true,
        externalUserName: true,
        secret: true,
        scopes: true,
        status: true,
        statusMessage: true,
        pixelId: true,
        capiEnabled: true,
        capiTestCode: true,
        leadPageId: true,
        leadPageName: true,
        audienceId: true,
        aiVisitorAudienceId: true,
        audienceSyncedAt: true,
        audienceSize: true,
      },
    });
    const linked = await tx.adAccount.findMany({
      where: { brandId, platform: "meta", source: "api" },
      select: { id: true, name: true, externalId: true, currency: true, lastSyncedAt: true, syncError: true },
    });
    return { connection, linked };
  });
  const { connection, linked } = loaded;
  if (!connection?.secret)
    return { available: metaAvailable(), connection: null, linked, adAccounts: [], pages: [], error: null };
  let adAccounts: z.infer<typeof adAccountSchema>[] = [];
  let pages: { id: string; name: string }[] = [];
  let error: string | null = null;
  try {
    const graph = await metaGraphFor(ctx.organizationId, connection.id, http);
    adAccounts = await graph.all("/me/adaccounts?fields=id,name,currency,account_status&limit=100", adAccountSchema, 5);
    if (connection.scopes.includes("pages_show_list"))
      pages = (await graph.all("/me/accounts?fields=id,name&limit=100", pageSchema, 5)).map((p) => ({
        id: p.id,
        name: p.name ?? p.id,
      }));
  } catch (e) {
    error = e instanceof MetaError ? e.message : "Could not read from Meta";
  }
  const { secret: _secret, ...safe } = connection;
  return { available: true, connection: safe, linked, adAccounts, pages, error };
}

/** Links one of the Meta user's ad accounts to the brand (creates an API-synced ad account). */
export async function linkMetaAdAccount(
  ctx: TenantContext,
  brandId: string,
  externalId: string,
  queue: JobQueue,
  http?: CmsHttp,
) {
  assertPermission(ctx, "integration:manage");
  if (!/^act_\d{1,30}$/.test(externalId)) throw validationFailed("Invalid Meta ad account id");
  const connection = await requireConnection(ctx, brandId);
  const graph = await metaGraphFor(ctx.organizationId, connection.id, http);
  const account = await graph.get(`/${externalId}?fields=id,name,currency`, adAccountSchema);
  const saved = await withTenant(ctx.organizationId, async (tx) => {
    const existing = await tx.adAccount.findFirst({ where: { brandId, platform: "meta", externalId } });
    if (existing) throw conflict("This ad account is already linked");
    const created = await tx.adAccount.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        platform: "meta",
        name: account.name ?? externalId,
        currency: account.currency,
        source: "api",
        externalId,
        connectionId: connection.id,
        createdById: ctx.userId,
      },
      select: { id: true },
    });
    await recordAudit(tx, ctx, { action: "ads.meta_account_linked", targetType: "ad_account", targetId: created.id });
    return created;
  });
  await enqueueJob(
    queue,
    metaSyncJob,
    { accountId: saved.id },
    {
      organizationId: ctx.organizationId,
      createdById: ctx.userId,
      idempotencyKey: `${saved.id}:linked`,
    },
  );
  return saved;
}

export async function requestMetaSync(ctx: TenantContext, brandId: string, queue: JobQueue) {
  assertPermission(ctx, "ads:write");
  const accounts = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    return tx.adAccount.findMany({ where: { brandId, platform: "meta", source: "api" }, select: { id: true } });
  });
  if (accounts.length === 0) throw conflict("Link a Meta ad account first");
  const minute = Math.floor(Date.now() / 60_000);
  for (const a of accounts)
    await enqueueJob(
      queue,
      metaSyncJob,
      { accountId: a.id },
      {
        organizationId: ctx.organizationId,
        createdById: ctx.userId,
        idempotencyKey: `${a.id}:manual:${minute}`,
      },
    );
  return accounts.length;
}

/** Forgets the tokens; synced spend and leads stay. Lead Ads stop arriving. */
export async function disconnectMeta(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "integration:manage");
  const connection = await requireConnection(ctx, brandId);
  await withTenant(ctx.organizationId, async (tx) => {
    await tx.adPlatformConnection.update({
      where: { id: connection.id },
      data: {
        secret: null,
        pageSecret: null,
        leadPageId: null,
        capiEnabled: false,
        status: "disconnected",
        statusMessage: "Disconnected; synced spend and leads are kept",
      },
    });
    await recordAudit(tx, ctx, {
      action: "ads.meta_disconnected",
      targetType: "ad_platform_connection",
      targetId: connection.id,
    });
  });
}
