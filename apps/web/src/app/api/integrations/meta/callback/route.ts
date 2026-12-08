import { createLogger, isAppError } from "@acknowleg/core";
import { cmsHttp } from "@acknowleg/domain/content";
import { completeMetaInstall, type MetaInstallState } from "@acknowleg/domain/meta";
import { resolveTenantBySlug } from "@acknowleg/tenancy";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { META_COOKIE_PATH, META_STATE_COOKIE } from "@/modules/ads/meta-cookie";
import { getSessionUser } from "@/server/session";
import { openValue } from "@/server/signed-cookie";

const log = createLogger("meta-callback");

/**
 * Facebook redirects here after the admin approves. The signed cookie set by "Connect Meta" must
 * match the state, member and age before the code is exchanged.
 */
export async function GET(request: Request) {
  const appUrl = (process.env.APP_URL ?? new URL(request.url).origin).replace(/\/$/, "");
  const jar = await cookies();
  const state = openValue<MetaInstallState>(jar.get(META_STATE_COOKIE)?.value);
  jar.set(META_STATE_COOKIE, "", { path: META_COOKIE_PATH, maxAge: 0 });
  const user = await getSessionUser();
  if (!user) return NextResponse.redirect(`${appUrl}/sign-in`);
  if (!state) return NextResponse.redirect(`${appUrl}/`);
  const page = `${appUrl}/o/${state.orgSlug}/brands/${state.brandId}/ads/meta`;
  try {
    const ctx = await resolveTenantBySlug(user.id, state.orgSlug);
    await completeMetaInstall(ctx, cmsHttp(), new URL(request.url).searchParams, state);
    return NextResponse.redirect(`${page}?meta=connected`);
  } catch (error) {
    if (!isAppError(error) || error.code === "INTERNAL") log.error({ err: error }, "meta install failed");
    const reason = error instanceof Error ? error.message : "Meta did not complete the connection";
    return NextResponse.redirect(`${page}?meta=failed&reason=${encodeURIComponent(reason.slice(0, 200))}`);
  }
}
