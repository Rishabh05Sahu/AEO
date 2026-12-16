import { conflict, isUuid, notFound } from "@statwide/core";
import { withShopifyShop, withTenant } from "@statwide/db";
import { defineJob, enqueueJob, NonRetryableJobError, registerJob, type JobQueue } from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { requireBrand } from "../../../brands/brand.service";
import { ShopifyError } from "./client";
import { enqueueRescan } from "../../../shopping/scan";
import { getWorkerQueue } from "../../../shared/worker-queue";
import { productsPage } from "./shop-queries";
import { shopifyClientFor } from "./token-store";

/** A catalog larger than this is truncated (and says so); shopping features work on the first part. */
export const MAX_PRODUCTS = 5000;
const DESCRIPTION_CHARS = 2000;

export const syncCatalogJob = defineJob({
  name: "shopify.sync-catalog",
  input: z.object({ connectionId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 60,
  timeoutSeconds: 600,
  concurrency: 1,
});

/** Queues a full catalog sync for a connected Shopify store. */
export async function requestCatalogSync(ctx: TenantContext, queue: JobQueue, brandId: string, connectionId: string) {
  assertPermission(ctx, "brand:write");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const connection = isUuid(connectionId)
      ? await tx.cmsConnection.findFirst({ where: { id: connectionId, brandId, kind: "shopify" } })
      : null;
    if (!connection) throw notFound("Shopify connection");
    if (!connection.secret) throw conflict("This store was disconnected; connect it again");
  });
  const bucket = Math.floor(Date.now() / 60_000);
  await enqueueJob(
    queue,
    syncCatalogJob,
    { connectionId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${connectionId}:${bucket}` },
  );
}

/**
 * Reads every product (100 per page, up to 5,000) and upserts it; products no longer in the store
 * are removed. Prices are the store's own variant price range.
 */
export const syncCatalogRegistration = registerJob(syncCatalogJob, async (job) => {
  const { organizationId, input } = job;
  const connection = await withTenant(organizationId, (tx) =>
    tx.cmsConnection.findFirst({ where: { id: input.connectionId, kind: "shopify" } }),
  );
  if (!connection?.secret) throw new NonRetryableJobError("Shopify connection missing or disconnected");
  const client = await shopifyClientFor(organizationId, connection).catch((error: unknown) => {
    if (error instanceof ShopifyError && !error.retryable) throw new NonRetryableJobError(error.message);
    throw error;
  });
  const syncedAt = new Date();
  let after: string | null = null;
  let count = 0;
  let truncated = false;
  do {
    const page = await productsPage(client, after);
    const nodes = page.products.nodes.slice(0, MAX_PRODUCTS - count);
    await withTenant(organizationId, async (tx) => {
      for (const p of nodes) {
        const data = {
          title: p.title.slice(0, 300),
          handle: p.handle,
          url: p.onlineStoreUrl,
          status: p.status.toLowerCase(),
          priceMin: p.priceRangeV2.minVariantPrice.amount,
          priceMax: p.priceRangeV2.maxVariantPrice.amount,
          currency: p.priceRangeV2.minVariantPrice.currencyCode,
          description: p.description.slice(0, DESCRIPTION_CHARS),
          cartVariantId: p.variants.nodes[0]?.id.match(/\/ProductVariant\/(\d+)$/)?.[1] ?? null,
          available: p.variants.nodes[0]?.availableForSale ?? false,
          platformUpdatedAt: new Date(p.updatedAt),
          syncedAt,
        };
        await tx.catalogProduct.upsert({
          where: { connectionId_externalId: { connectionId: connection.id, externalId: p.id } },
          create: {
            ...data,
            organizationId,
            brandId: connection.brandId,
            connectionId: connection.id,
            externalId: p.id,
          },
          update: data,
        });
      }
    });
    count += nodes.length;
    after = page.products.pageInfo.hasNextPage ? page.products.pageInfo.endCursor : null;
    if (after && count >= MAX_PRODUCTS) {
      truncated = true;
      after = null;
    }
  } while (after);
  const removed = truncated
    ? 0
    : (
        await withTenant(organizationId, (tx) =>
          tx.catalogProduct.deleteMany({ where: { connectionId: connection.id, syncedAt: { lt: syncedAt } } }),
        )
      ).count;
  await withTenant(organizationId, (tx) =>
    tx.cmsConnection.update({
      where: { id: connection.id },
      data: { statusMessage: `Catalog: ${count} products synced${truncated ? ` (first ${MAX_PRODUCTS} only)` : ""}` },
    }),
  );
  // Answers already collected may mention products that were just added or renamed. Best effort:
  // the sync itself succeeded, and new answers are scanned as they arrive anyway.
  const rescan = await Promise.resolve()
    .then(() => enqueueRescan(getWorkerQueue(), organizationId, connection.brandId, `catalog:${connection.id}`))
    .then(
      () => "queued",
      () => "not queued",
    );
  return { products: count, removed, truncated, rescan };
});

/**
 * Shopify webhooks (signature already verified): app/uninstalled forgets the token; shop/redact
 * (sent 48 hours after uninstall) erases the shop's catalog. customers/* need nothing: we store no
 * customer data from Shopify.
 */
export async function handleShopifyWebhook(topic: string, shop: string) {
  if (topic === "app/uninstalled" || topic === "shop/redact") {
    return withShopifyShop(shop, async (tx) => {
      if (topic === "shop/redact") await tx.catalogProduct.deleteMany({});
      const { count } = await tx.cmsConnection.updateMany({
        data: {
          secret: null,
          status: "disconnected",
          statusMessage:
            topic === "app/uninstalled"
              ? "The app was uninstalled from the store"
              : "Store data erased at Shopify's request",
        },
      });
      return { connections: count };
    });
  }
  return { connections: 0 };
}
