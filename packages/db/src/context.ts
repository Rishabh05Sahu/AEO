import { isUuid, validationFailed } from "@statwide/core";
import { getDb } from "./client";
import type { Prisma } from "./generated/prisma/client";

/** Transaction client carrying a database-enforced tenant or user context. */
export type Tx = Prisma.TransactionClient;

const DEFAULT_TIMEOUT_MS = 10_000;
const SCHEDULER_ON = "on";
const SHA256_HEX = /^[0-9a-f]{64}$/;

type ContextKey =
  | "app.org_id"
  | "app.user_id"
  | "app.scheduler"
  | "app.invite_token_hash"
  | "app.shopify_shop"
  | "app.tracking_key"
  | "app.api_key_hash"
  | "app.meta_page"
  | "app.report_token_hash"
  | "app.drain_token_hash"
  | "app.report_domain";

function runWithSettings<T>(settings: [ContextKey, string][], fn: (tx: Tx) => Promise<T>) {
  return getDb().$transaction(
    async (tx) => {
      // is_local = true: settings die with the transaction, so they cannot leak to the
      // next borrower of this pooled connection (ADR 0005).
      for (const [key, value] of settings) await tx.$executeRaw`SELECT set_config(${key}, ${value}, true)`;
      return fn(tx);
    },
    { timeout: DEFAULT_TIMEOUT_MS },
  );
}

function assertUuid(key: ContextKey, value: string): void {
  if (!isUuid(value)) throw validationFailed(`Invalid identifier for ${key}`);
}

/**
 * Run `fn` inside a transaction scoped to one organization. RLS restricts every
 * tenant table to that organization. Callers must have already authorized access.
 */
export async function withTenant<T>(organizationId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  assertUuid("app.org_id", organizationId);
  return runWithSettings([["app.org_id", organizationId]], fn);
}

/**
 * Tenant context plus the acting user. Required for per-user rows such as notifications, whose
 * RLS also checks user_id = app.user_id. Callers must have resolved the membership first.
 */
export async function withTenantUser<T>(
  organizationId: string,
  userId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  assertUuid("app.org_id", organizationId);
  assertUuid("app.user_id", userId);
  return runWithSettings(
    [
      ["app.org_id", organizationId],
      ["app.user_id", userId],
    ],
    fn,
  );
}

/**
 * Run `fn` with only a user context: the user can read their own memberships and the
 * organizations they belong to. Used before a tenant is selected.
 */
export async function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  assertUuid("app.user_id", userId);
  return runWithSettings([["app.user_id", userId]], fn);
}

/**
 * Scheduler context for background dispatchers. It can read monitoring_schedules rows across
 * organizations (ids and timing only) and nothing else. Work for a tenant must then run
 * inside withTenant. Never use it from request handlers.
 */
export async function withScheduler<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return runWithSettings([["app.scheduler", SCHEDULER_ON]], fn);
}

/**
 * Invitation-link context: unlocks reading the single invitation whose token hash matches.
 * The caller hashes the secret from the link; the raw token never reaches the database.
 */
export async function withInviteToken<T>(tokenHash: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!SHA256_HEX.test(tokenHash)) throw validationFailed("Invalid invitation token");
  return runWithSettings([["app.invite_token_hash", tokenHash]], fn);
}

const SHOPIFY_SHOP = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

/**
 * Shopify webhook context: unlocks only the CMS connections (and their catalog rows) of the one
 * shop named in a webhook whose signature the caller has verified. Used for app/uninstalled and
 * the mandatory privacy webhooks, which arrive without any organization.
 */
export async function withShopifyShop<T>(shopDomain: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!SHOPIFY_SHOP.test(shopDomain)) throw validationFailed("Invalid Shopify shop domain");
  return runWithSettings([["app.shopify_shop", shopDomain]], fn);
}

const META_PAGE = /^\d{1,30}$/;

/**
 * Meta Lead Ads webhook context (signature verified by the caller): unlocks reading the one ad
 * platform connection that subscribed this Facebook page, to learn its organization.
 */
export async function withMetaPage<T>(pageId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!META_PAGE.test(pageId)) throw validationFailed("Invalid Meta page id");
  return runWithSettings([["app.meta_page", pageId]], fn);
}

const TRACKING_KEY = /^agp_pk_[A-Za-z0-9]{24}$/;

/**
 * Tracking-script context: unlocks reading the one tracking site whose public key matches, so the
 * collect endpoint can learn its organization and allowed hosts. Writes then use withTenant.
 */
export async function withTrackingKey<T>(publicKey: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!TRACKING_KEY.test(publicKey)) throw validationFailed("Invalid tracking key");
  return runWithSettings([["app.tracking_key", publicKey]], fn);
}

/**
 * API-key context: unlocks reading the single API key whose sha256 matches. The caller hashes the
 * bearer token; the raw key never reaches the database.
 */
export async function withApiKeyHash<T>(keyHash: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!SHA256_HEX.test(keyHash)) throw validationFailed("Invalid API key");
  return runWithSettings([["app.api_key_hash", keyHash]], fn);
}

/**
 * Client-report context (A17): unlocks reading the single report link whose token hash matches, so
 * a public report page can learn its organization and brand. The caller hashes the link token.
 */
export async function withReportToken<T>(tokenHash: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!SHA256_HEX.test(tokenHash)) throw validationFailed("Invalid report link");
  return runWithSettings([["app.report_token_hash", tokenHash]], fn);
}

/**
 * Report-domain context (A17): unlocks reading the one agency report domain with this hostname,
 * for the TLS issuance check and for report pages served on that hostname.
 */
export async function withReportDomain<T>(hostname: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(hostname))
    throw validationFailed("Invalid hostname");
  return runWithSettings([["app.report_domain", hostname]], fn);
}

/**
 * Log-drain context (A8): unlocks reading the single drain whose token hash matches, so a push
 * can learn its organization and brand. The caller hashes the token from the URL.
 */
export async function withDrainToken<T>(tokenHash: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!SHA256_HEX.test(tokenHash)) throw validationFailed("Invalid log drain");
  return runWithSettings([["app.drain_token_hash", tokenHash]], fn);
}
