import { createLogger, isAppError } from "@statwide/core";
import { cmsHttp } from "@statwide/domain/content";
import { completeCrmInstall, CRM_LABEL, type CrmInstallState } from "@statwide/domain/revenue";
import { resolveTenantBySlug } from "@statwide/tenancy";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { CRM_COOKIE_PATH, CRM_STATE_COOKIE } from "@/modules/revenue/crm-cookie";
import { getJobQueue } from "@/server/job-queue";
import { getSessionUser } from "@/server/session";
import { openValue } from "@/server/signed-cookie";

const log = createLogger("crm-callback");

/**
 * C3.2: Salesforce or Zoho redirects here after the admin approves. The signed cookie must name
 * the same CRM as the path, and match the state, member and age, before the code is exchanged.
 */
export async function GET(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const appUrl = (process.env.APP_URL ?? new URL(request.url).origin).replace(/\/$/, "");
  const jar = await cookies();
  const state = openValue<CrmInstallState>(jar.get(CRM_STATE_COOKIE)?.value);
  jar.set(CRM_STATE_COOKIE, "", { path: CRM_COOKIE_PATH, maxAge: 0 });
  const user = await getSessionUser();
  if (!user) return NextResponse.redirect(`${appUrl}/sign-in`);
  if (!state || state.provider !== provider) return NextResponse.redirect(`${appUrl}/`);

  const page = `${appUrl}/o/${state.orgSlug}/brands/${state.brandId}/revenue`;
  try {
    const ctx = await resolveTenantBySlug(user.id, state.orgSlug);
    await completeCrmInstall(ctx, cmsHttp(), getJobQueue(), new URL(request.url).searchParams, state);
    return NextResponse.redirect(`${page}?crm=${provider}-connected`);
  } catch (error) {
    if (!isAppError(error) || error.code === "INTERNAL") log.error({ err: error, provider }, "crm install failed");
    const label = CRM_LABEL[state.provider];
    const reason = error instanceof Error ? error.message : `${label} did not complete the connection`;
    return NextResponse.redirect(`${page}?crm=${provider}-failed&reason=${encodeURIComponent(reason.slice(0, 200))}`);
  }
}
