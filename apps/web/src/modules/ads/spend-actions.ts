"use server";

import {
  beginSpendInstall,
  disconnectSpend,
  isSpendPlatform,
  linkSpendAccount,
  requestSpendSync,
  SPEND_LABEL,
} from "@statwide/domain/ads";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { sealValue } from "@/server/signed-cookie";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";
import { SPEND_COOKIE_PATH, SPEND_STATE_COOKIE } from "./spend-cookie";

const adsPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/ads`;
const platformOf = (value: string) => {
  if (!isSpendPlatform(value)) throw new Error("Unknown ad platform");
  return value;
};

/** C3.1 / C3.4: "Connect Google Ads / LinkedIn Ads"; the state goes into a signed httpOnly cookie. */
export async function connectSpendAction(orgSlug: string, brandId: string, platform: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  const p = platformOf(platform);
  let target = "";
  const state = await runAction("ads.platform_connect", async () => {
    const install = await beginSpendInstall(ctx, p, brandId, {
      orgSlug,
      redirectUri: `${(process.env.APP_URL ?? "").replace(/\/$/, "")}${SPEND_COOKIE_PATH}/${p}/callback`,
    });
    (await cookies()).set(SPEND_STATE_COOKIE, sealValue(install.state), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: SPEND_COOKIE_PATH,
      maxAge: 600,
    });
    target = install.url;
    return `Redirecting to ${SPEND_LABEL[p]}…`;
  });
  if (state.status === "success") redirect(target as Route);
  return state;
}

export async function linkSpendAccountAction(
  orgSlug: string,
  brandId: string,
  platform: string,
  _prev: ActionState,
  form: FormData,
) {
  const ctx = await requireTenant(orgSlug);
  const p = platformOf(platform);
  return runAction("ads.account_link", async () => {
    await linkSpendAccount(
      ctx,
      brandId,
      p,
      (() => {
        const v = form.get("account");
        return typeof v === "string" ? v : "";
      })(),
      getJobQueue(),
    );
    revalidatePath(adsPath(orgSlug, brandId));
    return "Account linked; the last 28 days are syncing";
  });
}

export async function syncSpendAction(orgSlug: string, brandId: string, platform: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  const p = platformOf(platform);
  return runAction("ads.platform_sync", async () => {
    const n = await requestSpendSync(ctx, brandId, p, getJobQueue());
    return `${n} account${n === 1 ? "" : "s"} syncing`;
  });
}

export async function disconnectSpendAction(orgSlug: string, brandId: string, platform: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  const p = platformOf(platform);
  return runAction("ads.platform_disconnect", async () => {
    await disconnectSpend(ctx, brandId, p);
    revalidatePath(adsPath(orgSlug, brandId));
    return `${SPEND_LABEL[p]} disconnected`;
  });
}
