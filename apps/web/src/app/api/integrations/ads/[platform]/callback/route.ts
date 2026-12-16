import { createLogger, isAppError } from "@statwide/core";
import { completeSpendInstall, type SpendInstallState } from "@statwide/domain/ads";
import { cmsHttp } from "@statwide/domain/content";
import { resolveTenantBySlug } from "@statwide/tenancy";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SPEND_COOKIE_PATH, SPEND_STATE_COOKIE } from "@/modules/ads/spend-cookie";
import { getSessionUser } from "@/server/session";
import { openValue } from "@/server/signed-cookie";

const log = createLogger("ads-callback");

/** C3.1 / C3.4: Google or LinkedIn returns here; the signed cookie must name the same platform. */
export async function GET(request: Request, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  const appUrl = (process.env.APP_URL ?? new URL(request.url).origin).replace(/\/$/, "");
  const jar = await cookies();
  const state = openValue<SpendInstallState>(jar.get(SPEND_STATE_COOKIE)?.value);
  jar.set(SPEND_STATE_COOKIE, "", { path: SPEND_COOKIE_PATH, maxAge: 0 });
  const user = await getSessionUser();
  if (!user) return NextResponse.redirect(`${appUrl}/sign-in`);
  if (!state || state.platform !== platform) return NextResponse.redirect(`${appUrl}/`);
  const page = `${appUrl}/o/${state.orgSlug}/brands/${state.brandId}/ads`;
  try {
    const ctx = await resolveTenantBySlug(user.id, state.orgSlug);
    await completeSpendInstall(ctx, cmsHttp(), new URL(request.url).searchParams, state);
    return NextResponse.redirect(`${page}?ads=${platform}-connected`);
  } catch (error) {
    if (!isAppError(error) || error.code === "INTERNAL") log.error({ err: error, platform }, "ads install failed");
    const reason = error instanceof Error ? error.message : "The connection did not complete";
    return NextResponse.redirect(`${page}?ads=${platform}-failed&reason=${encodeURIComponent(reason.slice(0, 200))}`);
  }
}
