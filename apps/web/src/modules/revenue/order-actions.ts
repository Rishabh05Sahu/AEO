"use server";

import { enableWooOrders, requestOrderSync } from "@statwide/domain/orders";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

/** Queues a sync of the last 60 days of store orders and their traffic sources. */
export async function syncOrdersAction(orgSlug: string, brandId: string, connectionId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("revenue.orders_sync", async () => {
    await requestOrderSync(ctx, getJobQueue(), brandId, connectionId);
    revalidatePath(`/o/${orgSlug}/brands/${brandId}/revenue/results`);
    return "Syncing orders… refresh in a minute.";
  });
}

/** ORD-02: turns on WooCommerce order sync for a connected WordPress site. */
export async function enableWooOrdersAction(
  orgSlug: string,
  brandId: string,
  connectionId: string,
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("revenue.woocommerce_orders", async () => {
    await enableWooOrders(ctx, getJobQueue(), brandId, connectionId);
    revalidatePath(`/o/${orgSlug}/brands/${brandId}/revenue/results`);
    return "WooCommerce orders on. Syncing… refresh in a minute.";
  });
}
