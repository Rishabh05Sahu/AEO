import { conflict, isUuid, notFound } from "@statwide/core";
import { decryptSecret } from "@statwide/core/secrets";
import { withTenant } from "@statwide/db";
import { defineJob, enqueueJob, NonRetryableJobError, registerJob, type JobQueue } from "@statwide/jobs";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { secretContext } from "../content/cms/connection.service";
import { cmsHttp } from "../content/cms/default-http";
import { moneyToMicros } from "./journey";
import { WOO_PAGE_SIZE, wooDate, WooCommerceError, wooOrderSource, wooOrdersPage, wooOrderState } from "./woocommerce";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Same window as Shopify: each sync re-reads it, so status changes (refunds) are picked up. */
export const WOO_ORDER_WINDOW_DAYS = 60;
export const WOO_MAX_ORDERS = 20_000;
/** `config.orders` value of a WordPress connection whose WooCommerce orders are synced. */
export const WOO_ORDERS = "woocommerce";

export const syncWooOrdersJob = defineJob({
  name: "woocommerce.sync-orders",
  input: z.object({ connectionId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 120,
  timeoutSeconds: 900,
  concurrency: 1,
});

export const isWooOrdersOn = (config: unknown) =>
  typeof config === "object" && config !== null && (config as Record<string, unknown>).orders === WOO_ORDERS;

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
};

/** Turns on WooCommerce order sync for a connected WordPress site and queues the first sync. */
export async function enableWooOrders(ctx: TenantContext, queue: JobQueue, brandId: string, connectionId: string) {
  assertPermission(ctx, "revenue:manage");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const connection = isUuid(connectionId)
      ? await tx.cmsConnection.findFirst({ where: { id: connectionId, brandId, kind: "wordpress" } })
      : null;
    if (!connection) throw notFound("WordPress connection");
    if (!connection.secret) throw conflict("This site was disconnected; connect it again");
    const config = (connection.config ?? {}) as Record<string, unknown>;
    await tx.cmsConnection.update({
      where: { id: connection.id },
      data: { config: { ...config, orders: WOO_ORDERS } },
    });
    await recordAudit(tx, ctx, {
      action: "revenue.woocommerce_orders_enabled",
      targetType: "cms_connection",
      targetId: connection.id,
    });
  });
  await enqueueWooSync(
    queue,
    ctx.organizationId,
    connectionId,
    `enable:${Math.floor(Date.now() / 60_000)}`,
    ctx.userId,
  );
}

export function enqueueWooSync(
  queue: JobQueue,
  organizationId: string,
  connectionId: string,
  bucket: string,
  createdById?: string,
) {
  return enqueueJob(
    queue,
    syncWooOrdersJob,
    { connectionId },
    { organizationId, idempotencyKey: `${connectionId}:woo:${bucket}`, ...(createdById ? { createdById } : {}) },
  );
}

/** Reads the last 60 days of orders, 100 per page, and upserts each with its attributed source. */
export const syncWooOrdersRegistration = registerJob(syncWooOrdersJob, async ({ organizationId, input }) => {
  const connection = await withTenant(organizationId, (tx) =>
    tx.cmsConnection.findFirst({ where: { id: input.connectionId, kind: "wordpress" } }),
  );
  if (!connection?.secret || !isWooOrdersOn(connection.config))
    throw new NonRetryableJobError("WooCommerce order sync is off or the site was disconnected");
  const site = {
    siteUrl: connection.siteUrl,
    username: connection.username,
    password: decryptSecret(connection.secret, secretContext(organizationId)),
  };
  const storeHosts = [hostOf(connection.siteUrl)].filter((h): h is string => !!h);
  const since = new Date(Date.now() - WOO_ORDER_WINDOW_DAYS * DAY_MS);
  const syncedAt = new Date();
  let count = 0;
  let fromAi = 0;
  let truncated = false;
  for (let page = 1; ; page++) {
    const orders = await wooOrdersPage(cmsHttp(), site, since, page).catch((error: unknown) => {
      if (error instanceof WooCommerceError && !error.retryable) throw new NonRetryableJobError(error.message);
      throw error;
    });
    const kept = orders.filter((o) => wooOrderState(o.status) !== "skip").slice(0, WOO_MAX_ORDERS - count);
    await withTenant(organizationId, async (tx) => {
      for (const o of kept) {
        const source = wooOrderSource(o, storeHosts);
        if (source.channel === "ai") fromAi++;
        const externalId = `woo:${o.id}`;
        const data = {
          name: `#${o.number ?? o.id}`.slice(0, 50),
          orderedAt: wooDate(o.date_created_gmt),
          currency: o.currency.toUpperCase(),
          totalMicros: moneyToMicros(o.total),
          cancelled: wooOrderState(o.status) === "cancelled",
          ...source,
          syncedAt,
        };
        await tx.storeOrder.upsert({
          where: { connectionId_externalId: { connectionId: connection.id, externalId } },
          create: { organizationId, brandId: connection.brandId, connectionId: connection.id, externalId, ...data },
          update: data,
        });
      }
    });
    count += kept.length;
    if (orders.length < WOO_PAGE_SIZE) break;
    if (count >= WOO_MAX_ORDERS) {
      truncated = true;
      break;
    }
  }
  return { status: "synced", orders: count, fromAi, truncated };
});
