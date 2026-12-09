import { createHash, randomBytes, randomUUID } from "node:crypto";
import { conflict, isUuid, notFound, validationFailed } from "@statwide/core";
import { withDrainToken, withTenant } from "@statwide/db";
import { getStorage, tenantKey } from "@statwide/storage";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { isAiRelevant, parseDrainBody, toCombinedLine } from "./drain-format";

const TOKEN = /^swd_[A-Za-z0-9_-]{43}$/;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const HOUR_MS = 60 * 60 * 1000;
export const MAX_DRAINS_PER_BRAND = 5;
/** Kept bytes per drain and hour; pushes beyond it are acknowledged and dropped (never retried). */
export const MAX_KEPT_BYTES_PER_HOUR = 20 * 1024 * 1024;
export const MAX_DRAIN_BODY_BYTES = 5 * 1024 * 1024;

export const createDrainSchema = z.object({
  name: z.string().trim().min(2).max(80),
  verifyCode: z
    .string()
    .trim()
    .max(200)
    .regex(/^[\w.-]*$/, "Use the verification value exactly as Vercel shows it")
    .optional(),
});

/** Creates a drain; the full URL token is returned once, only its hash is kept. */
export async function createLogDrain(ctx: TenantContext, brandId: string, raw: unknown) {
  assertPermission(ctx, "integration:manage");
  const input = parseInput(createDrainSchema, raw);
  const token = `swd_${randomBytes(32).toString("base64url")}`;
  const drain = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    if ((await tx.logDrain.count({ where: { brandId } })) >= MAX_DRAINS_PER_BRAND)
      throw conflict(`A brand can have at most ${MAX_DRAINS_PER_BRAND} log drains`);
    const created = await tx.logDrain.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        name: input.name,
        tokenHash: hashToken(token),
        prefix: token.slice(0, 10),
        verifyCode: input.verifyCode || null,
        createdById: ctx.userId,
      },
      select: { id: true, name: true, prefix: true },
    });
    await recordAudit(tx, ctx, { action: "website.log_drain_created", targetType: "log_drain", targetId: created.id });
    return created;
  });
  return { ...drain, token };
}

export async function listLogDrains(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  if (!isUuid(brandId)) throw notFound("Brand");
  return withTenant(ctx.organizationId, (tx) =>
    tx.logDrain.findMany({
      where: { brandId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        prefix: true,
        lastReceivedAt: true,
        receivedTotal: true,
        keptTotal: true,
        createdAt: true,
      },
    }),
  );
}

/** Deletes a drain, its pending batches and the aggregates of the hours it delivered. */
export async function deleteLogDrain(ctx: TenantContext, brandId: string, drainId: string) {
  assertPermission(ctx, "integration:manage");
  const keys = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const drain = isUuid(drainId) ? await tx.logDrain.findFirst({ where: { id: drainId, brandId } }) : null;
    if (!drain) throw notFound("Log drain");
    const batches = await tx.logDrainBatch.findMany({ where: { drainId }, select: { storageKey: true } });
    const imports = await tx.logImport.findMany({
      where: { drainId, storageKey: { not: null } },
      select: { storageKey: true },
    });
    await tx.logDrain.delete({ where: { id: drain.id } });
    await recordAudit(tx, ctx, { action: "website.log_drain_deleted", targetType: "log_drain", targetId: drain.id });
    return [...batches, ...imports].map((b) => b.storageKey!);
  });
  for (const key of keys) await getStorage().delete(key);
}

export type DrainReceipt =
  | { status: "unknown" }
  | { status: "verify"; verifyCode: string | null }
  | { status: "accepted"; received: number; kept: number; dropped: boolean };

/** Resolves a drain from its URL token (for the verification handshake too). */
async function drainFor(token: string) {
  if (!TOKEN.test(token)) return null;
  const tokenHash = hashToken(token);
  return withDrainToken(tokenHash, (tx) =>
    tx.logDrain.findFirst({
      where: { tokenHash },
      select: { id: true, organizationId: true, brandId: true, verifyCode: true },
    }),
  );
}

export async function drainVerification(token: string): Promise<DrainReceipt> {
  const drain = await drainFor(token);
  return drain ? { status: "verify", verifyCode: drain.verifyCode } : { status: "unknown" };
}

/**
 * One push: parse, keep only AI crawler and AI referral requests, and store them as combined-log
 * lines for the current hour. IP addresses of other visitors are never stored.
 */
export async function receiveDrainPush(token: string, body: string, now = new Date()): Promise<DrainReceipt> {
  const drain = await drainFor(token);
  if (!drain) return { status: "unknown" };
  if (body.length > MAX_DRAIN_BODY_BYTES) throw validationFailed("Push larger than 5 MB");
  const { records, entries } = parseDrainBody(body);
  const kept = entries.filter(isAiRelevant);
  const hour = new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);
  let dropped = false;
  if (kept.length) {
    const text = `${kept.map(toCombinedLine).join("\n")}\n`;
    const bytes = Buffer.byteLength(text);
    const used = await withTenant(drain.organizationId, (tx) =>
      tx.logDrainBatch.aggregate({ where: { drainId: drain.id, hour }, _sum: { bytes: true } }),
    );
    if ((used._sum.bytes ?? 0) + bytes > MAX_KEPT_BYTES_PER_HOUR) dropped = true;
    else {
      const id = randomUUID();
      const storageKey = tenantKey(drain.organizationId, "drains", drain.id, id);
      await getStorage().put(storageKey, text, "text/plain");
      await withTenant(drain.organizationId, (tx) =>
        tx.logDrainBatch.create({
          data: {
            id,
            organizationId: drain.organizationId,
            brandId: drain.brandId,
            drainId: drain.id,
            hour,
            storageKey,
            lines: kept.length,
            bytes,
          },
        }),
      );
    }
  }
  await withTenant(drain.organizationId, (tx) =>
    tx.logDrain.update({
      where: { id: drain.id },
      data: {
        lastReceivedAt: now,
        receivedTotal: { increment: records },
        keptTotal: { increment: dropped ? 0 : kept.length },
      },
    }),
  );
  return { status: "accepted", received: records, kept: dropped ? 0 : kept.length, dropped };
}
