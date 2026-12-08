import { withTenant } from "@acknowleg/db";
import { defineJob, enqueueJob, registerJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { requireBrand } from "../brands/brand.service";
import { matchProducts, PRODUCT_RULES_VERSION } from "./match";

export const RESCAN_DAYS = 90;
const MAX_RESCAN_ANSWERS = 2000;
const MAX_PRODUCTS = 5000;

/**
 * SHP-03/04: finds the brand's active catalog products in one stored answer and replaces that
 * answer's product mentions. Deterministic (no model call), so it can be re-run at will.
 */
export async function scanSnapshotProducts(organizationId: string, snapshotId: string) {
  return withTenant(organizationId, async (tx) => {
    const snapshot = await tx.answerSnapshot.findFirst({
      where: { id: snapshotId },
      select: {
        id: true,
        brandId: true,
        answerText: true,
        citations: { select: { url: true } },
        brand: { select: { name: true, aliases: true } },
        promptRun: { select: { prompt: { select: { text: true } } } },
      },
    });
    if (!snapshot) return { status: "missing" as const, products: 0 };
    const products = await tx.catalogProduct.findMany({
      where: { brandId: snapshot.brandId, status: "active" },
      select: { id: true, title: true, handle: true, url: true, priceMin: true, priceMax: true, currency: true },
      take: MAX_PRODUCTS,
    });
    await tx.productMention.deleteMany({ where: { snapshotId } });
    if (products.length === 0) return { status: "no_catalog" as const, products: 0 };
    const matches = matchProducts(
      snapshot.answerText,
      snapshot.citations.map((c) => c.url),
      products.map((p) => ({
        ...p,
        priceMin: p.priceMin === null ? null : Number(p.priceMin),
        priceMax: p.priceMax === null ? null : Number(p.priceMax),
      })),
      [snapshot.brand.name, ...snapshot.brand.aliases],
      snapshot.promptRun.prompt.text,
    );
    if (matches.length) {
      await tx.productMention.createMany({
        data: matches.map((m) => ({
          organizationId,
          brandId: snapshot.brandId,
          snapshotId,
          productId: m.productId,
          method: m.method,
          matchedText: m.matchedText,
          position: m.position,
          cited: m.cited,
          prompted: m.prompted,
          unrecognized: m.unrecognized,
          statedPrice: m.statedPrice?.amount ?? null,
          statedCurrency: m.statedPrice?.currency ?? null,
          priceStatus: m.priceStatus,
          excerpt: m.excerpt,
          rulesVersion: PRODUCT_RULES_VERSION,
        })),
      });
    }
    return { status: "scanned" as const, products: matches.length };
  });
}

export const rescanJob = defineJob({
  name: "shopping.rescan",
  input: z.object({ brandId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 60,
  timeoutSeconds: 900,
  concurrency: 1,
});

/** Re-scans the brand's answers from the last 90 days (after a catalog sync or on request). */
export const rescanRegistration = registerJob(rescanJob, async ({ organizationId, input }) => {
  const since = new Date(Date.now() - RESCAN_DAYS * 86_400_000);
  const snapshots = await withTenant(organizationId, (tx) =>
    tx.answerSnapshot.findMany({
      where: { brandId: input.brandId, collectedAt: { gte: since } },
      select: { id: true },
      orderBy: { collectedAt: "desc" },
      take: MAX_RESCAN_ANSWERS,
    }),
  );
  let mentions = 0;
  for (const s of snapshots) mentions += (await scanSnapshotProducts(organizationId, s.id)).products;
  return { answers: snapshots.length, mentions };
});

export async function enqueueRescan(
  queue: JobQueue,
  organizationId: string,
  brandId: string,
  reason: string,
  createdById?: string,
) {
  const bucket = Math.floor(Date.now() / 60_000);
  await enqueueJob(
    queue,
    rescanJob,
    { brandId },
    { organizationId, createdById, idempotencyKey: `${brandId}:${reason}:${bucket}` },
  );
}

/** "Rescan answers" (members who can run monitoring). */
export async function requestRescan(ctx: TenantContext, queue: JobQueue, brandId: string) {
  assertPermission(ctx, "visibility:run");
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  await enqueueRescan(queue, ctx.organizationId, brandId, "manual", ctx.userId);
}
