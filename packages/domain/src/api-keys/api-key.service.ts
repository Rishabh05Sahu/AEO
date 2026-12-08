import { createHash, randomBytes } from "node:crypto";
import { isUuid, notFound, unauthenticated, validationFailed } from "@acknowleg/core";
import { withApiKeyHash, withTenant } from "@acknowleg/db";
import {
  API_SCOPES,
  assertPermission,
  can,
  resolveTenantById,
  type Permission,
  type TenantContext,
} from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";

const PREFIX = "agp_live_";
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const KEY = /^agp_live_[A-Za-z0-9]{40}$/;
const TOUCH_EVERY_MS = 60_000;

export const hashApiKey = (key: string) => createHash("sha256").update(key).digest("hex");

const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  scopes: z.array(z.enum(API_SCOPES)).min(1, "Choose at least one scope"),
  expiresInDays: z.coerce.number().int().min(1).max(730).optional(),
});

/**
 * API-01: creates a key that acts as the calling member, limited to the chosen scopes. A member
 * cannot mint a scope their own role lacks. The full key is returned once; only its hash is kept.
 */
export async function createApiKey(ctx: TenantContext, input: unknown) {
  assertPermission(ctx, "api_key:manage");
  const data = parseInput(createSchema, input);
  const missing = data.scopes.filter((s) => !can({ ...ctx, scopes: undefined }, s));
  if (missing.length) throw validationFailed(`Your role does not allow: ${missing.join(", ")}`);
  const key = PREFIX + [...randomBytes(40)].map((b) => ALPHABET[b % ALPHABET.length]).join("");
  const record = await withTenant(ctx.organizationId, async (tx) => {
    const created = await tx.apiKey.create({
      data: {
        organizationId: ctx.organizationId,
        name: data.name,
        keyHash: hashApiKey(key),
        prefix: key.slice(0, PREFIX.length + 4),
        scopes: [...new Set(data.scopes)],
        createdById: ctx.userId,
        expiresAt: data.expiresInDays ? new Date(Date.now() + data.expiresInDays * 86_400_000) : null,
      },
      select: { id: true, prefix: true, scopes: true, expiresAt: true },
    });
    await recordAudit(tx, ctx, {
      action: "api_key.created",
      targetType: "api_key",
      targetId: created.id,
      metadata: { scopes: created.scopes },
    });
    return created;
  });
  return { ...record, key };
}

export async function listApiKeys(ctx: TenantContext) {
  assertPermission(ctx, "api_key:manage");
  return withTenant(ctx.organizationId, (tx) =>
    tx.apiKey.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        prefix: true,
        scopes: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
        revokedAt: true,
        createdById: true,
      },
    }),
  );
}

export async function revokeApiKey(ctx: TenantContext, keyId: string) {
  assertPermission(ctx, "api_key:manage");
  await withTenant(ctx.organizationId, async (tx) => {
    const key = isUuid(keyId) ? await tx.apiKey.findFirst({ where: { id: keyId, revokedAt: null } }) : null;
    if (!key) throw notFound("API key");
    await tx.apiKey.update({ where: { id: key.id }, data: { revokedAt: new Date() } });
    await recordAudit(tx, ctx, { action: "api_key.revoked", targetType: "api_key", targetId: key.id });
  });
}

/**
 * Resolves `Authorization: Bearer agp_live_…` to the creator's tenant context with the key's scopes.
 * Revoked, expired or malformed keys, and keys whose creator left the organization, are refused
 * with the same error so a caller learns nothing about which case applied.
 */
export async function authenticateApiKey(token: string, now = new Date()): Promise<TenantContext> {
  if (!KEY.test(token)) throw unauthenticated("Invalid API key");
  const keyHash = hashApiKey(token);
  const key = await withApiKeyHash(keyHash, (tx) =>
    tx.apiKey.findFirst({
      where: { keyHash },
      select: {
        id: true,
        organizationId: true,
        createdById: true,
        scopes: true,
        revokedAt: true,
        expiresAt: true,
        lastUsedAt: true,
      },
    }),
  );
  if (!key || key.revokedAt || (key.expiresAt && key.expiresAt <= now)) throw unauthenticated("Invalid API key");
  let member: TenantContext;
  try {
    member = await resolveTenantById(key.createdById, key.organizationId);
  } catch {
    throw unauthenticated("Invalid API key");
  }
  if (!key.lastUsedAt || now.getTime() - key.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    await withTenant(key.organizationId, (tx) =>
      tx.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: now } }),
    );
  }
  return { ...member, scopes: new Set(key.scopes as Permission[]) };
}
