import { randomBytes } from "node:crypto";
import { conflict, notFound, validationFailed } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { enqueueJob, type JobQueue } from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import type { CmsHttp } from "../content/cms/cms-http";
import {
  exchangeGoogleCode,
  googleAppConfig,
  googleAuthorizeUrl,
  SEARCH_CONSOLE_SCOPE,
  sealGoogleTokens,
} from "./oauth";
import { listSearchConsoleSites, pickSite } from "./search-console";
import { searchSyncJob } from "./sync.job";

const STATE_TTL_MS = 10 * 60_000;

/** What the signed state cookie carries between "Connect Google" and Google's redirect back. */
export interface GoogleInstallState {
  nonce: string;
  orgSlug: string;
  brandId: string;
  userId: string;
  redirectUri: string;
  issuedAt: number;
}

export const googleAvailable = () => googleAppConfig() !== null;

/** Starts "Connect Google" (brand admins): Google's consent URL and the state to sign. */
export async function beginGoogleInstall(
  ctx: TenantContext,
  brandId: string,
  input: { orgSlug: string; redirectUri: string },
) {
  assertPermission(ctx, "integration:manage");
  const app = googleAppConfig();
  if (!app) throw validationFailed("Google is not configured on this server");
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const state: GoogleInstallState = {
    nonce: randomBytes(16).toString("hex"),
    orgSlug: input.orgSlug,
    brandId,
    userId: ctx.userId,
    redirectUri: input.redirectUri,
    issuedAt: Date.now(),
  };
  return {
    url: googleAuthorizeUrl({ clientId: app.clientId, redirectUri: input.redirectUri, state: state.nonce }),
    state,
  };
}

export function queueSearchSync(
  queue: JobQueue,
  organizationId: string,
  connectionId: string,
  bucket: string,
  by?: string,
) {
  return enqueueJob(
    queue,
    searchSyncJob,
    { connectionId },
    { organizationId, idempotencyKey: `${connectionId}:gsc:${bucket}`, ...(by ? { createdById: by } : {}) },
  );
}

/**
 * Callback: the state must match the signed cookie (same member, within 10 minutes) before the
 * code is exchanged. Tokens are encrypted per organization; the Search Console property matching
 * the brand's domain is chosen and a first sync is queued.
 */
export async function completeGoogleInstall(
  ctx: TenantContext,
  http: CmsHttp,
  queue: JobQueue,
  query: URLSearchParams,
  state: GoogleInstallState | null,
) {
  assertPermission(ctx, "integration:manage");
  const app = googleAppConfig();
  if (!app) throw validationFailed("Google is not configured on this server");
  if (query.get("error")) throw validationFailed(`Google: ${query.get("error")}`);
  const valid =
    state !== null &&
    query.get("state") === state.nonce &&
    state.userId === ctx.userId &&
    Date.now() - state.issuedAt < STATE_TTL_MS &&
    Boolean(query.get("code"));
  if (!valid) throw validationFailed("The Google connection could not be verified; start again from the Prompts page");

  const tokens = await exchangeGoogleCode(http, app, query.get("code")!, state.redirectUri);
  if (!tokens.scopes.includes(SEARCH_CONSOLE_SCOPE))
    throw validationFailed("Search Console access was not granted; connect again and allow it");
  const sites = await listSearchConsoleSites(http, tokens.accessToken);
  const connection = await withTenant(ctx.organizationId, async (tx) => {
    const brand = await requireBrand(tx, ctx, state.brandId);
    const site = pickSite(sites, brand.domain);
    const data = {
      secret: sealGoogleTokens(ctx.organizationId, tokens),
      scopes: tokens.scopes,
      availableSites: sites.slice(0, 200),
      searchConsoleSite: site,
      status: "ok",
      statusMessage: site ? null : "Choose the Search Console property for this brand",
    };
    const saved = await tx.googleConnection.upsert({
      where: { brandId: brand.id },
      create: { organizationId: ctx.organizationId, brandId: brand.id, createdById: ctx.userId, ...data },
      update: data,
      select: { id: true, searchConsoleSite: true },
    });
    await recordAudit(tx, ctx, {
      action: "integration.google_connected",
      targetType: "google_connection",
      targetId: saved.id,
      metadata: { site, sites: sites.length },
    });
    return saved;
  });
  if (connection.searchConsoleSite)
    await queueSearchSync(queue, ctx.organizationId, connection.id, `connect:${Date.now()}`, ctx.userId);
  return connection;
}

async function requireConnection(ctx: TenantContext, brandId: string) {
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const connection = await tx.googleConnection.findUnique({ where: { brandId } });
    if (!connection) throw notFound("Google connection");
    return connection;
  });
}

/** Chooses which of the account's Search Console properties belongs to this brand. */
export async function selectSearchConsoleSite(ctx: TenantContext, queue: JobQueue, brandId: string, site: unknown) {
  assertPermission(ctx, "integration:manage");
  const connection = await requireConnection(ctx, brandId);
  if (typeof site !== "string" || !connection.availableSites.includes(site))
    throw validationFailed("Choose one of the properties this Google account can read");
  await withTenant(ctx.organizationId, (tx) =>
    tx.googleConnection.update({
      where: { id: connection.id },
      data: { searchConsoleSite: site, statusMessage: null },
    }),
  );
  await queueSearchSync(queue, ctx.organizationId, connection.id, `site:${Date.now()}`, ctx.userId);
}

export async function requestSearchSync(ctx: TenantContext, queue: JobQueue, brandId: string) {
  assertPermission(ctx, "integration:manage");
  const connection = await requireConnection(ctx, brandId);
  if (!connection.secret) throw conflict("Google was disconnected; connect it again");
  if (!connection.searchConsoleSite) throw conflict("Choose the Search Console property first");
  await queueSearchSync(queue, ctx.organizationId, connection.id, `${Math.floor(Date.now() / 60_000)}`, ctx.userId);
}

/** Removes the connection and its synced queries (Google access should also be removed in the Google account). */
export async function disconnectGoogle(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "integration:manage");
  const connection = await requireConnection(ctx, brandId);
  await withTenant(ctx.organizationId, async (tx) => {
    await tx.googleConnection.delete({ where: { id: connection.id } });
    await recordAudit(tx, ctx, {
      action: "integration.google_disconnected",
      targetType: "google_connection",
      targetId: connection.id,
    });
  });
}
