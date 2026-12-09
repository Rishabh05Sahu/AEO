import { randomBytes } from "node:crypto";
import { conflict, notFound, validationFailed } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { enqueueJob, type JobQueue } from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import type { CmsHttp } from "../content/cms/cms-http";
import { listGa4Properties, pickGa4Property, type Ga4Property } from "./analytics";
import { queueGa4Sync } from "./ga4-sync.job";
import {
  ANALYTICS_SCOPE,
  exchangeGoogleCode,
  googleAppConfig,
  googleAuthorizeUrl,
  PRODUCT_SCOPE,
  SEARCH_CONSOLE_SCOPE,
  sealGoogleTokens,
  type GoogleProduct,
} from "./oauth";
import { listSearchConsoleSites, pickSite } from "./search-console";
import { searchSyncJob } from "./sync.job";

const STATE_TTL_MS = 10 * 60_000;

/** What the signed state cookie carries between "Connect" and Google's redirect back. */
export interface GoogleInstallState {
  nonce: string;
  orgSlug: string;
  brandId: string;
  userId: string;
  redirectUri: string;
  issuedAt: number;
  /** Search Console (Prompts) or GA4 (Results); absent in states issued before GA4. */
  product?: GoogleProduct;
}

export const googleAvailable = () => googleAppConfig() !== null;

/** Starts "Connect" (brand admins): Google's consent URL for one product and the state to sign. */
export async function beginGoogleInstall(
  ctx: TenantContext,
  brandId: string,
  input: { orgSlug: string; redirectUri: string; product?: GoogleProduct },
) {
  assertPermission(ctx, "integration:manage");
  const app = googleAppConfig();
  if (!app) throw validationFailed("Google is not configured on this server");
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const product = input.product ?? "search";
  const state: GoogleInstallState = {
    nonce: randomBytes(16).toString("hex"),
    orgSlug: input.orgSlug,
    brandId,
    userId: ctx.userId,
    redirectUri: input.redirectUri,
    issuedAt: Date.now(),
    product,
  };
  return {
    url: googleAuthorizeUrl({ clientId: app.clientId, redirectUri: input.redirectUri, state: state.nonce, product }),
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
 * code is exchanged. With include_granted_scopes the new token covers every product granted so
 * far; for each one, the property matching the brand is chosen (an earlier choice is kept) and a
 * first sync is queued.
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
  if (!valid) throw validationFailed("The Google connection could not be verified; start again");

  const product = state.product ?? "search";
  const tokens = await exchangeGoogleCode(http, app, query.get("code")!, state.redirectUri);
  if (!tokens.scopes.includes(PRODUCT_SCOPE[product]))
    throw validationFailed(
      `${product === "search" ? "Search Console" : "Google Analytics"} access was not granted; connect again and allow it`,
    );
  const sites = tokens.scopes.includes(SEARCH_CONSOLE_SCOPE)
    ? await listSearchConsoleSites(http, tokens.accessToken)
    : null;
  const properties = tokens.scopes.includes(ANALYTICS_SCOPE) ? await listGa4Properties(http, tokens.accessToken) : null;

  const connection = await withTenant(ctx.organizationId, async (tx) => {
    const brand = await requireBrand(tx, ctx, state.brandId);
    const existing = await tx.googleConnection.findUnique({ where: { brandId: brand.id } });
    const keep = <T>(value: T | null | undefined, allowed: T[]) => (value && allowed.includes(value) ? value : null);
    const site = sites ? (keep(existing?.searchConsoleSite, sites) ?? pickSite(sites, brand.domain)) : null;
    const ga4 = properties
      ? (keep(
          existing?.ga4Property,
          properties.map((p) => p.id),
        ) ?? pickGa4Property(properties, [brand.domain, brand.name]))
      : null;
    const missing = [
      sites && !site ? "Search Console property" : null,
      properties && !ga4 ? "GA4 property" : null,
    ].filter(Boolean);
    const data = {
      secret: sealGoogleTokens(ctx.organizationId, tokens),
      scopes: tokens.scopes,
      ...(sites ? { availableSites: sites.slice(0, 200), searchConsoleSite: site } : {}),
      ...(properties ? { ga4Properties: properties.slice(0, 200) as unknown as object, ga4Property: ga4 } : {}),
      status: "ok",
      statusMessage: missing.length ? `Choose the ${missing.join(" and ")} for this brand` : null,
    };
    const saved = await tx.googleConnection.upsert({
      where: { brandId: brand.id },
      create: { organizationId: ctx.organizationId, brandId: brand.id, createdById: ctx.userId, ...data },
      update: data,
      select: { id: true, searchConsoleSite: true, ga4Property: true },
    });
    await recordAudit(tx, ctx, {
      action: "integration.google_connected",
      targetType: "google_connection",
      targetId: saved.id,
      metadata: { product, site, ga4 },
    });
    return saved;
  });
  const bucket = `connect:${Date.now()}`;
  if (connection.searchConsoleSite) await queueSearchSync(queue, ctx.organizationId, connection.id, bucket, ctx.userId);
  if (connection.ga4Property) await queueGa4Sync(queue, ctx.organizationId, connection.id, bucket, ctx.userId);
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

/** Chooses which GA4 property belongs to this brand. */
export async function selectGa4Property(ctx: TenantContext, queue: JobQueue, brandId: string, property: unknown) {
  assertPermission(ctx, "integration:manage");
  const connection = await requireConnection(ctx, brandId);
  const known = (connection.ga4Properties as unknown as Ga4Property[]).map((p) => p.id);
  if (typeof property !== "string" || !known.includes(property))
    throw validationFailed("Choose one of the GA4 properties this Google account can read");
  await withTenant(ctx.organizationId, (tx) =>
    tx.googleConnection.update({ where: { id: connection.id }, data: { ga4Property: property, statusMessage: null } }),
  );
  await queueGa4Sync(queue, ctx.organizationId, connection.id, `property:${Date.now()}`, ctx.userId);
}

/** Queues a sync of one product now (brand admins). */
export async function requestGoogleSync(ctx: TenantContext, queue: JobQueue, brandId: string, product: GoogleProduct) {
  assertPermission(ctx, "integration:manage");
  const connection = await requireConnection(ctx, brandId);
  if (!connection.secret) throw conflict("Google was disconnected; connect it again");
  const bucket = `${Math.floor(Date.now() / 60_000)}`;
  if (product === "search") {
    if (!connection.searchConsoleSite) throw conflict("Choose the Search Console property first");
    await queueSearchSync(queue, ctx.organizationId, connection.id, bucket, ctx.userId);
  } else {
    if (!connection.ga4Property) throw conflict("Choose the GA4 property first");
    await queueGa4Sync(queue, ctx.organizationId, connection.id, bucket, ctx.userId);
  }
}

export const requestSearchSync = (ctx: TenantContext, queue: JobQueue, brandId: string) =>
  requestGoogleSync(ctx, queue, brandId, "search");

/** Removes the connection and everything synced (Google access should also be removed in the Google account). */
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
