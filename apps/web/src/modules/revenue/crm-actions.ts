"use server";

import { beginCrmInstall, CRM_LABEL, disconnectCrm, isOAuthCrm, requestCrmSync } from "@statwide/domain/revenue";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { sealValue } from "@/server/signed-cookie";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";
import { CRM_COOKIE_PATH, CRM_STATE_COOKIE } from "./crm-cookie";

const revenuePath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/revenue`;
const provider = (value: string) => {
  if (!isOAuthCrm(value)) throw new Error("Unknown CRM");
  return value;
};

/** C3.2: starts "Connect Salesforce / Zoho CRM"; the state (with the PKCE verifier) goes into a signed httpOnly cookie. */
export async function connectCrmAction(orgSlug: string, brandId: string, crm: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  const p = provider(crm);
  let target = "";
  const state = await runAction("revenue.crm_connect", async () => {
    const install = await beginCrmInstall(ctx, p, brandId, {
      orgSlug,
      redirectUri: `${(process.env.APP_URL ?? "").replace(/\/$/, "")}${CRM_COOKIE_PATH}/${p}/callback`,
    });
    (await cookies()).set(CRM_STATE_COOKIE, sealValue(install.state), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: CRM_COOKIE_PATH,
      maxAge: 600,
    });
    target = install.url;
    return `Redirecting to ${CRM_LABEL[p]}…`;
  });
  if (state.status === "success") redirect(target as Route);
  return state;
}

export async function syncOAuthCrmAction(orgSlug: string, brandId: string, crm: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  const p = provider(crm);
  return runAction("revenue.crm_sync", async () => {
    await requestCrmSync(ctx, getJobQueue(), brandId, p);
    revalidatePath(revenuePath(orgSlug, brandId));
    return `Syncing ${CRM_LABEL[p]}…`;
  });
}

export async function disconnectOAuthCrmAction(orgSlug: string, brandId: string, crm: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  const p = provider(crm);
  return runAction("revenue.crm_disconnect", async () => {
    await disconnectCrm(ctx, brandId, p);
    revalidatePath(revenuePath(orgSlug, brandId));
    return `${CRM_LABEL[p]} disconnected`;
  });
}
