import { createLogger, isAppError } from "@acknowleg/core";
import { cmsHttp } from "@acknowleg/domain/content";
import { completeHubSpotInstall, type HubSpotInstallState } from "@acknowleg/domain/revenue";
import { resolveTenantBySlug } from "@acknowleg/tenancy";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { HUBSPOT_COOKIE_PATH, HUBSPOT_STATE_COOKIE } from "@/modules/revenue/hubspot-cookie";
import { getJobQueue } from "@/server/job-queue";
import { getSessionUser } from "@/server/session";
import { openValue } from "@/server/signed-cookie";

const log = createLogger("hubspot-callback");

/**
 * HubSpot redirects here after the admin approves the app. The signed cookie set when "Connect
 * HubSpot" was clicked must match the state, member and age before the code is exchanged.
 */
export async function GET(request: Request) {
  const appUrl = (process.env.APP_URL ?? new URL(request.url).origin).replace(/\/$/, "");
  const jar = await cookies();
  const state = openValue<HubSpotInstallState>(jar.get(HUBSPOT_STATE_COOKIE)?.value);
  jar.set(HUBSPOT_STATE_COOKIE, "", { path: HUBSPOT_COOKIE_PATH, maxAge: 0 });
  const user = await getSessionUser();
  if (!user) return NextResponse.redirect(`${appUrl}/sign-in`);
  if (!state) return NextResponse.redirect(`${appUrl}/`);

  const page = `${appUrl}/o/${state.orgSlug}/brands/${state.brandId}/revenue`;
  try {
    const ctx = await resolveTenantBySlug(user.id, state.orgSlug);
    await completeHubSpotInstall(ctx, cmsHttp(), getJobQueue(), new URL(request.url).searchParams, state);
    return NextResponse.redirect(`${page}?hubspot=connected`);
  } catch (error) {
    if (!isAppError(error) || error.code === "INTERNAL") log.error({ err: error }, "hubspot install failed");
    const reason = error instanceof Error ? error.message : "HubSpot did not complete the connection";
    return NextResponse.redirect(`${page}?hubspot=failed&reason=${encodeURIComponent(reason.slice(0, 200))}`);
  }
}
