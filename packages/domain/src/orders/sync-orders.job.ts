import { conflict, isUuid, notFound } from "@statwide/core";
import { withScheduler, withTenant } from "@statwide/db";
import {
  defineJob,
  enqueueJob,
  NonRetryableJobError,
  registerJob,
  registerSystemJob,
  type JobQueue,
} from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { requireBrand } from "../brands/brand.service";
import { ShopifyError } from "../content/cms/shopify/client";
import { ordersPage, type ShopifyOrderPage } from "../content/cms/shopify/order-queries";
import { shopifyClientFor } from "../content/cms/shopify/token-store";
import { moneyToMicros, orderSource } from "./journey";
import { enqueueWooSync, isWooOrdersOn } from "./woo-sync.job";

/** Shopify returns 60 days of orders without read_all_orders; a daily sync re-reads them all. */
export const ORDER_WINDOW_DAYS = 60;
/** Upper bound per sync; a store above it is truncated and the result says so. */
export const MAX_ORDERS = 20_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const syncOrdersJob = defineJob({
  name: "shopify.sync-orders",
  input: z.object({ connectionId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 120,
  timeoutSeconds: 900,
  concurrency: 1,
});

function hostOf(url: unknown): string | null {
  if (typeof url !== "string" || !url) return null;
  try {
    return new URL(url.includes("://") ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Queues an order sync for a connected Shopify store or WooCommerce site (brand admins). */
export async function requestOrderSync(ctx: TenantContext, queue: JobQueue, brandId: string, connectionId: string) {
  assertPermission(ctx, "revenue:manage");
  const kind = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const connection = isUuid(connectionId)
      ? await tx.cmsConnection.findFirst({
          where: { id: connectionId, brandId, kind: { in: ["shopify", "wordpress"] } },
        })
      : null;
    if (!connection || (connection.kind === "wordpress" && !isWooOrdersOn(connection.config)))
      throw notFound("Store connection");
    if (!connection.secret) throw conflict("This store was disconnected; connect it again");
    return connection.kind;
  });
  const bucket = Math.floor(Date.now() / 60_000);
  if (kind === "wordpress") return enqueueWooSync(queue, ctx.organizationId, connectionId, `${bucket}`, ctx.userId);
  await enqueueJob(
    queue,
    syncOrdersJob,
    { connectionId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${connectionId}:${bucket}` },
  );
}

/**
 * Reads the last 60 days of orders (100 per page) and upserts each with the source of its
 * customer journey. Test orders are skipped. Only order number, date, total and source are kept.
 */
export const syncOrdersRegistration = registerJob(syncOrdersJob, async (job) => {
  const { organizationId, input } = job;
  const connection = await withTenant(organizationId, (tx) =>
    tx.cmsConnection.findFirst({ where: { id: input.connectionId, kind: "shopify" } }),
  );
  if (!connection?.secret) throw new NonRetryableJobError("Shopify connection missing or disconnected");
  const settings = (connection.config ?? {}) as Record<string, unknown>;
  const scopes = Array.isArray(settings.scopes) ? (settings.scopes as unknown[]) : null;
  if (scopes && !scopes.includes("read_orders"))
    throw new NonRetryableJobError("Reconnect the store to allow reading orders (read_orders)");
  const storeHosts = [hostOf(connection.siteUrl), hostOf(settings.primaryDomain)].filter((h): h is string => !!h);
  const client = await shopifyClientFor(organizationId, connection).catch((error: unknown) => {
    if (error instanceof ShopifyError && !error.retryable) throw new NonRetryableJobError(error.message);
    throw error;
  });
  const since = new Date(Date.now() - ORDER_WINDOW_DAYS * DAY_MS);
  const syncedAt = new Date();
  let after: string | null = null;
  let count = 0;
  let fromAi = 0;
  let truncated = false;
  do {
    const page: ShopifyOrderPage = await ordersPage(client, since, after).catch((error: unknown) => {
      if (error instanceof ShopifyError && !error.retryable) throw new NonRetryableJobError(error.message);
      throw error;
    });
    const nodes = page.orders.nodes.filter((o) => !o.test).slice(0, MAX_ORDERS - count);
    await withTenant(organizationId, async (tx) => {
      for (const o of nodes) {
        const source = orderSource(o.customerJourneySummary, storeHosts);
        if (source.channel === "ai") fromAi++;
        const data = {
          name: o.name.slice(0, 50),
          orderedAt: new Date(o.createdAt),
          currency: o.totalPriceSet.shopMoney.currencyCode,
          totalMicros: moneyToMicros(o.totalPriceSet.shopMoney.amount),
          cancelled: Boolean(o.cancelledAt),
          ...source,
          syncedAt,
        };
        await tx.storeOrder.upsert({
          where: { connectionId_externalId: { connectionId: connection.id, externalId: o.id } },
          create: {
            organizationId,
            brandId: connection.brandId,
            connectionId: connection.id,
            externalId: o.id,
            ...data,
          },
          update: data,
        });
      }
    });
    count += nodes.length;
    after = page.orders.pageInfo.hasNextPage ? page.orders.pageInfo.endCursor : null;
    if (after && count >= MAX_ORDERS) {
      truncated = true;
      after = null;
    }
  } while (after);
  return { status: "synced", orders: count, fromAi, truncated };
});

/** Daily at 04:00 UTC: every connected Shopify store and WooCommerce site syncs its orders once. */
export function orderSyncDispatcher(queue: JobQueue) {
  return registerSystemJob(
    { name: "shopify.dispatch-order-syncs", cron: "0 4 * * *", timeoutSeconds: 300 },
    async (log) => {
      const connections = await withScheduler((tx) =>
        tx.cmsConnection.findMany({
          where: {
            secret: { not: null },
            OR: [{ kind: "shopify" }, { kind: "wordpress", config: { path: ["orders"], equals: "woocommerce" } }],
          },
          select: { id: true, kind: true, organizationId: true },
          take: 5000,
        }),
      );
      const day = new Date().toISOString().slice(0, 10);
      for (const c of connections)
        if (c.kind === "wordpress") await enqueueWooSync(queue, c.organizationId, c.id, day);
        else
          await enqueueJob(
            queue,
            syncOrdersJob,
            { connectionId: c.id },
            {
              organizationId: c.organizationId,
              idempotencyKey: `${c.id}:orders:${day}`,
            },
          );
      if (connections.length) log.info({ stores: connections.length }, "order syncs dispatched");
    },
  );
}
