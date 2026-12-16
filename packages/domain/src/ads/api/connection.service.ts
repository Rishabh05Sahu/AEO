import { randomBytes } from "node:crypto";
import { conflict, isUuid, notFound, validationFailed } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { enqueueJob, type JobQueue } from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import type { CmsHttp } from "../../content/cms/cms-http";
import { cmsHttp } from "../../content/cms/default-http";
import { listSpendAccounts } from "./platforms";
import {
  SPEND_LABEL,
  SPEND_PLATFORMS,
  spendAppConfig,
  spendAuthorizeUrl,
  spendGrant,
  type SpendPlatform,
} from "./providers";
import { spendSyncJob } from "./sync.job";
import { sealSpendTokens, spendTokenFor } from "./token-store";

const STATE_TTL_MS = 10 * 60_000;

export interface SpendInstallState {
  platform: SpendPlatform;
  nonce: string;
  orgSlug: string;
  brandId: string;
  userId: string;
  redirectUri: string;
  issuedAt: number;
}

export const isSpendPlatform = (value: string): value is SpendPlatform =>
  (SPEND_PLATFORMS as readonly string[]).includes(value);

/** "Connect Google Ads / LinkedIn Ads" (admins who manage integrations). */
export async function beginSpendInstall(
  ctx: TenantContext,
  platform: SpendPlatform,
  brandId: string,
  input: { orgSlug: string; redirectUri: string },
) {
  assertPermission(ctx, "integration:manage");
  const app = spendAppConfig(platform);
  if (!app) throw validationFailed(`${SPEND_LABEL[platform]} is not configured on this server`);
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const state: SpendInstallState = {
    platform,
    nonce: randomBytes(16).toString("hex"),
    orgSlug: input.orgSlug,
    brandId,
    userId: ctx.userId,
    redirectUri: input.redirectUri,
    issuedAt: Date.now(),
  };
  return { url: spendAuthorizeUrl(platform, app, { redirectUri: input.redirectUri, state: state.nonce }), state };
}

/** Callback: verified state, then the sealed token is stored; accounts are linked next. */
export async function completeSpendInstall(
  ctx: TenantContext,
  http: CmsHttp,
  query: URLSearchParams,
  state: SpendInstallState | null,
) {
  assertPermission(ctx, "integration:manage");
  if (!state || !isSpendPlatform(state.platform))
    throw validationFailed("The ads connection could not be verified; start again");
  const label = SPEND_LABEL[state.platform];
  const app = spendAppConfig(state.platform);
  if (!app) throw validationFailed(`${label} is not configured on this server`);
  if (query.get("error")) throw validationFailed(`${label}: ${query.get("error_description") ?? query.get("error")}`);
  const valid =
    query.get("state") === state.nonce &&
    state.userId === ctx.userId &&
    Date.now() - state.issuedAt < STATE_TTL_MS &&
    Boolean(query.get("code"));
  if (!valid) throw validationFailed(`The ${label} connection could not be verified; start again from the Ads tab`);
  const tokens = await spendGrant(state.platform, http, app, {
    code: query.get("code")!,
    redirectUri: state.redirectUri,
  });
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, state.brandId);
    const data = {
      externalUserId: "oauth",
      secret: sealSpendTokens(ctx.organizationId, tokens),
      scopes: [],
      status: "ok",
      statusMessage: `Connected to ${label}; link an ad account`,
    };
    const saved = await tx.adPlatformConnection.upsert({
      where: { brandId_platform: { brandId: state.brandId, platform: state.platform } },
      create: {
        ...data,
        organizationId: ctx.organizationId,
        brandId: state.brandId,
        platform: state.platform,
        createdById: ctx.userId,
      },
      update: data,
      select: { id: true },
    });
    await recordAudit(tx, ctx, {
      action: "ads.platform_connected",
      targetType: "ad_platform_connection",
      targetId: saved.id,
      metadata: { platform: state.platform },
    });
    return saved;
  });
}

async function requireConnection(ctx: TenantContext, brandId: string, platform: SpendPlatform) {
  if (!isUuid(brandId)) throw notFound("Brand");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const connection = await tx.adPlatformConnection.findFirst({ where: { brandId, platform } });
    if (!connection?.secret) throw notFound(`${SPEND_LABEL[platform]} connection`);
    return connection;
  });
}

/** Connection state plus, when connected, the accounts the user can still link. */
export async function getSpendConnection(
  ctx: TenantContext,
  brandId: string,
  platform: SpendPlatform,
  http: CmsHttp = cmsHttp(),
) {
  assertPermission(ctx, "ads:write");
  if (!isUuid(brandId)) throw notFound("Brand");
  const loaded = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const connection = await tx.adPlatformConnection.findFirst({
      where: { brandId, platform },
      select: { id: true, secret: true, status: true, statusMessage: true },
    });
    const linked = await tx.adAccount.findMany({
      where: { brandId, platform, source: "api" },
      select: { id: true, externalId: true, name: true, currency: true, lastSyncedAt: true, syncError: true },
    });
    return { connection, linked };
  });
  const app = spendAppConfig(platform);
  const base = { platform, available: app !== null, linked: loaded.linked };
  if (!loaded.connection) return { ...base, connection: null, linkable: [] };
  const { id, secret, status, statusMessage } = loaded.connection;
  let linkable: { externalId: string; name: string; currency: string }[] = [];
  let listError: string | null = null;
  if (secret && app) {
    try {
      const token = await spendTokenFor(platform, ctx.organizationId, id, http);
      const known = new Set(loaded.linked.map((a) => a.externalId));
      linkable = (await listSpendAccounts(platform, http, token, app)).filter((a) => !known.has(a.externalId));
    } catch (error) {
      listError = error instanceof Error ? error.message : String(error);
    }
  }
  return { ...base, connection: { connected: secret !== null, status, statusMessage, listError }, linkable };
}

/** Links one account the connection can read; its last 28 days are synced at once. */
export async function linkSpendAccount(
  ctx: TenantContext,
  brandId: string,
  platform: SpendPlatform,
  externalId: string,
  queue: JobQueue,
  http: CmsHttp = cmsHttp(),
) {
  assertPermission(ctx, "integration:manage");
  if (!/^\d{1,20}$/.test(externalId)) throw validationFailed("Invalid ad account id");
  const connection = await requireConnection(ctx, brandId, platform);
  const app = spendAppConfig(platform);
  if (!app) throw validationFailed(`${SPEND_LABEL[platform]} is not configured on this server`);
  const token = await spendTokenFor(platform, ctx.organizationId, connection.id, http);
  const account = (await listSpendAccounts(platform, http, token, app)).find((a) => a.externalId === externalId);
  if (!account) throw notFound("Ad account");
  const saved = await withTenant(ctx.organizationId, async (tx) => {
    if (await tx.adAccount.findFirst({ where: { brandId, platform, externalId } }))
      throw conflict("This ad account is already linked");
    const created = await tx.adAccount.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        platform,
        name: account.name,
        currency: account.currency,
        source: "api",
        externalId,
        connectionId: connection.id,
        createdById: ctx.userId,
      },
      select: { id: true },
    });
    await recordAudit(tx, ctx, {
      action: "ads.account_linked",
      targetType: "ad_account",
      targetId: created.id,
      metadata: { platform },
    });
    return created;
  });
  await enqueueJob(
    queue,
    spendSyncJob,
    { accountId: saved.id },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${saved.id}:linked` },
  );
  return saved;
}

export async function requestSpendSync(ctx: TenantContext, brandId: string, platform: SpendPlatform, queue: JobQueue) {
  assertPermission(ctx, "ads:write");
  const connection = await requireConnection(ctx, brandId, platform);
  const accounts = await withTenant(ctx.organizationId, (tx) =>
    tx.adAccount.findMany({
      where: { brandId, platform, source: "api", connectionId: connection.id },
      select: { id: true },
    }),
  );
  const bucket = Math.floor(Date.now() / 60_000);
  for (const a of accounts)
    await enqueueJob(
      queue,
      spendSyncJob,
      { accountId: a.id },
      { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${a.id}:sync:${bucket}` },
    );
  return accounts.length;
}

/** Forgets the token; linked accounts keep their synced days and can take report uploads again. */
export async function disconnectSpend(ctx: TenantContext, brandId: string, platform: SpendPlatform) {
  assertPermission(ctx, "integration:manage");
  const connection = await requireConnection(ctx, brandId, platform);
  await withTenant(ctx.organizationId, async (tx) => {
    await tx.adPlatformConnection.update({
      where: { id: connection.id },
      data: { secret: null, status: "disconnected", statusMessage: "Disconnected" },
    });
    await recordAudit(tx, ctx, {
      action: "ads.platform_disconnected",
      targetType: "ad_platform_connection",
      targetId: connection.id,
      metadata: { platform },
    });
  });
}
