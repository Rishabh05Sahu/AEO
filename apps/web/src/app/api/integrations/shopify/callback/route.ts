import { createLogger, isAppError } from "@acknowleg/core";
import { cmsHttp, completeShopifyInstall, type InstallState } from "@acknowleg/domain/content";
import { resolveTenantBySlug } from "@acknowleg/tenancy";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SHOPIFY_COOKIE_PATH, SHOPIFY_STATE_COOKIE } from "@/modules/content/shopify-cookie";
import { getSessionUser } from "@/server/session";
import { openValue } from "@/server/signed-cookie";

const log = createLogger("shopify-callback");

/**
 * Shopify redirects here after the merchant approves the install. The signed cookie set when
 * "Connect" was clicked, Shopify's HMAC, the nonce, the shop and the signed-in member must all
 * match (checked in completeShopifyInstall) before the code is exchanged for a token.
 */
export async function GET(request: Request) {
  const appUrl = process.env.APP_URL ?? new URL(request.url).origin;
  const jar = await cookies();
  const state = openValue<InstallState>(jar.get(SHOPIFY_STATE_COOKIE)?.value);
  jar.set(SHOPIFY_STATE_COOKIE, "", { path: SHOPIFY_COOKIE_PATH, maxAge: 0 });
  const user = await getSessionUser();
  if (!user) return NextResponse.redirect(`${appUrl}/sign-in`);
  if (!state) return NextResponse.redirect(`${appUrl}/`);

  const contentPage = `${appUrl}/o/${state.orgSlug}/brands/${state.brandId}/content`;
  try {
    const ctx = await resolveTenantBySlug(user.id, state.orgSlug);
    await completeShopifyInstall(ctx, cmsHttp(), new URL(request.url).searchParams, state);
    return NextResponse.redirect(`${contentPage}?shopify=connected`);
  } catch (error) {
    if (!isAppError(error) || error.code === "INTERNAL") log.error({ err: error }, "shopify install failed");
    const reason = isAppError(error) ? error.message : "Shopify did not complete the connection";
    return NextResponse.redirect(`${contentPage}?shopify=failed&reason=${encodeURIComponent(reason.slice(0, 200))}`);
  }
}
