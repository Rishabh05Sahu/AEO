"use server";

import { openBillingPortal, startCheckout, syncBilling } from "@acknowleg/domain/billing";
import { cmsHttp } from "@acknowleg/domain/content";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { requireUser } from "@/server/session";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

/** Creates the Paddle transaction; its id (in `value`) opens Paddle's checkout overlay in the browser. */
export async function checkoutAction(orgSlug: string, plan: string, _prev: ActionState): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  const user = await requireUser();
  let transactionId = "";
  const state = await runAction("billing.checkout", async () => {
    transactionId = (await startCheckout(ctx, cmsHttp(), { plan, email: user.email })).transactionId;
    return "Opening checkout…";
  });
  return state.status === "success" ? { ...state, value: transactionId } : state;
}

/** Sends the owner to Paddle's customer portal (payment method, invoices, cancel). */
export async function portalAction(orgSlug: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  let url = "";
  const state = await runAction("billing.portal", async () => {
    url = (await openBillingPortal(ctx, cmsHttp())).url;
    return "Opening Paddle…";
  });
  if (state.status === "success") redirect(url as Route);
  return state;
}

export async function syncBillingAction(orgSlug: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("billing.sync", async () => {
    const { plan } = await syncBilling(ctx, cmsHttp());
    revalidatePath(`/o/${orgSlug}/settings/billing`);
    return `Plan: ${plan}`;
  });
}
