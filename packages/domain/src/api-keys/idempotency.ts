import { createHash } from "node:crypto";
import { conflict, validationFailed } from "@acknowleg/core";
import { isUniqueViolation, withTenant } from "@acknowleg/db";
import type { TenantContext } from "@acknowleg/tenancy";

/** API-05: a key is remembered for 24 hours per organization. */
export const IDEMPOTENCY_TTL_MS = 24 * 3_600_000;
const KEY = /^[\x21-\x7e]{1,255}$/;

export const requestHash = (method: string, path: string, body: string) =>
  createHash("sha256").update(`${method}\n${path}\n${body}`).digest("hex");

export interface StoredResponse {
  status: number;
  body: unknown;
}

/**
 * Runs `execute` once per (organization, Idempotency-Key). A retry with the same request gets the
 * stored response (`replayed: true`); the same key with a different request is a CONFLICT.
 * The key is claimed before running, so concurrent duplicates get CONFLICT instead of a second run.
 * Errors and 5xx responses release the claim, so they can be retried with the same key.
 */
export async function withIdempotency(
  ctx: TenantContext,
  key: string,
  hash: string,
  execute: () => Promise<StoredResponse>,
  now = new Date(),
): Promise<StoredResponse & { replayed: boolean }> {
  if (!KEY.test(key)) throw validationFailed("Idempotency-Key must be 1–255 visible ASCII characters");
  const fresh = new Date(now.getTime() - IDEMPOTENCY_TTL_MS);
  const find = () =>
    withTenant(ctx.organizationId, (tx) =>
      tx.idempotencyRecord.findFirst({ where: { key, createdAt: { gt: fresh } } }),
    );
  const replay = (record: { requestHash: string; status: number; body: unknown }) => {
    if (record.requestHash !== hash) throw conflict("This Idempotency-Key was already used with a different request");
    if (record.status === 0) throw conflict("A request with this Idempotency-Key is in progress; retry shortly");
    return { status: record.status, body: record.body, replayed: true };
  };

  const existing = await find();
  if (existing) return replay(existing);

  // Claim the key first (status 0 = in progress), so a concurrent duplicate cannot run it twice.
  let claimId: string;
  try {
    claimId = await withTenant(ctx.organizationId, async (tx) => {
      await tx.idempotencyRecord.deleteMany({ where: { key, createdAt: { lte: fresh } } });
      const claim = await tx.idempotencyRecord.create({
        data: { organizationId: ctx.organizationId, key, requestHash: hash, status: 0, body: {} },
        select: { id: true },
      });
      return claim.id;
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const winner = await find();
    if (winner) return replay(winner);
    throw conflict("A request with this Idempotency-Key is in progress; retry shortly");
  }
  const release = () =>
    withTenant(ctx.organizationId, (tx) => tx.idempotencyRecord.deleteMany({ where: { id: claimId } }));
  let result: StoredResponse;
  try {
    result = await execute();
  } catch (error) {
    await release();
    throw error;
  }
  if (result.status >= 500) {
    await release();
    return { ...result, replayed: false };
  }
  await withTenant(ctx.organizationId, (tx) =>
    tx.idempotencyRecord.update({
      where: { id: claimId },
      data: { status: result.status, body: result.body ?? {} },
    }),
  );
  return { ...result, replayed: false };
}
