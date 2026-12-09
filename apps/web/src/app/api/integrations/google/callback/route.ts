import { createLogger, isAppError } from "@statwide/core";
import { cmsHttp } from "@statwide/domain/content";
import { completeGoogleInstall, type GoogleInstallState } from "@statwide/domain/google";
import { resolveTenantBySlug } from "@statwide/tenancy";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { GOOGLE_COOKIE_PATH, GOOGLE_STATE_COOKIE } from "@/modules/google/cookie";
import { getJobQueue } from "@/server/job-queue";
import { getSessionUser } from "@/server/session";
import { openValue } from "@/server/signed-cookie";

const log = createLogger("google-callback");

/**
 * Google redirects here after the admin consents. The signed cookie set when "Connect Google" was
 * clicked must match the state, member and age before the code is exchanged.
 */
export async function GET(request: Request) {
  const appUrl = (process.env.APP_URL ?? new URL(request.url).origin).replace(/\/$/, "");
  const jar = await cookies();
  const state = openValue<GoogleInstallState>(jar.get(GOOGLE_STATE_COOKIE)?.value);
  jar.set(GOOGLE_STATE_COOKIE, "", { path: GOOGLE_COOKIE_PATH, maxAge: 0 });
  const user = await getSessionUser();
  if (!user) return NextResponse.redirect(`${appUrl}/sign-in`);
  if (!state) return NextResponse.redirect(`${appUrl}/`);

  const page = `${appUrl}/o/${state.orgSlug}/brands/${state.brandId}/${state.product === "analytics" ? "revenue/results" : "prompts"}`;
  try {
    const ctx = await resolveTenantBySlug(user.id, state.orgSlug);
    await completeGoogleInstall(ctx, cmsHttp(), getJobQueue(), new URL(request.url).searchParams, state);
    return NextResponse.redirect(`${page}?google=connected`);
  } catch (error) {
    if (!isAppError(error) || error.code === "INTERNAL") log.error({ err: error }, "google install failed");
    const reason = error instanceof Error ? error.message : "Google did not complete the connection";
    return NextResponse.redirect(`${page}?google=failed&reason=${encodeURIComponent(reason.slice(0, 200))}`);
  }
}
