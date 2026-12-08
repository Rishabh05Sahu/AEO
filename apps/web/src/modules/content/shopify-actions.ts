"use server";

import { beginShopifyInstall, requestCatalogSync } from "@acknowleg/domain/content";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { sealValue } from "@/server/signed-cookie";
import { requireTenant } from "@/server/tenant";
import { SHOPIFY_COOKIE_PATH, SHOPIFY_STATE_COOKIE } from "./shopify-cookie";
import type { ActionState } from "@/shared/utilities/action-state";

/** Starts "Connect Shopify": the state goes into a signed httpOnly cookie, then the merchant approves on Shopify. */
export async function connectShopifyAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  let target = "";
  const state = await runAction("content.shopify_connect", async () => {
    const shop = form.get("shop");
    const install = await beginShopifyInstall(ctx, brandId, {
      shop: typeof shop === "string" ? shop : "",
      orgSlug,
      redirectUri: `${process.env.APP_URL ?? ""}/api/integrations/shopify/callback`,
    });
    (await cookies()).set(SHOPIFY_STATE_COOKIE, sealValue(install.state), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: SHOPIFY_COOKIE_PATH,
      maxAge: 600,
    });
    target = install.url;
    return "Redirecting to Shopify…";
  });
  if (state.status === "success") redirect(target as Route);
  return state;
}

export async function syncCatalogAction(orgSlug: string, brandId: string, connectionId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("content.shopify_sync", async () => {
    await requestCatalogSync(ctx, getJobQueue(), brandId, connectionId);
    revalidatePath(`/o/${orgSlug}/brands/${brandId}/content`);
    return "Syncing products…";
  });
}
