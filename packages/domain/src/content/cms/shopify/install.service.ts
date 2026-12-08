import { createHash, randomBytes } from "node:crypto";
import { validationFailed } from "@acknowleg/core";
import { withTenant, type Prisma } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../../../audit";
import { requireBrand } from "../../../brands/brand.service";
import type { CmsHttp } from "../cms-http";
import { CONNECTION_FIELDS } from "../connection.service";
import { ShopifyClient } from "./client";
import { installUrl, normalizeShop, shopifyAppConfig, verifyQueryHmac } from "./oauth";
import { exchangeCode } from "./token-grant";
import { sealTokens } from "./token-store";
import { shopInfo } from "./shop-queries";

const toJson = (value: unknown) => value as Prisma.InputJsonValue;

/** Signed install state: ties the callback to the member, organization and brand that started it. */
export interface InstallState {
  nonce: string;
  orgSlug: string;
  brandId: string;
  userId: string;
  shop: string;
  issuedAt: number;
}

const STATE_TTL_MS = 10 * 60_000;

/**
 * Step 1 of "Connect Shopify": validates the shop, checks permission, and returns Shopify's
 * install URL plus the state to keep in an httpOnly cookie (the callback must present both).
 */
export async function beginShopifyInstall(
  ctx: TenantContext,
  brandId: string,
  input: { shop: string; orgSlug: string; redirectUri: string },
) {
  assertPermission(ctx, "integration:manage");
  const app = shopifyAppConfig();
  if (!app)
    throw validationFailed("Shopify is not configured on this server (SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET)");
  const shop = normalizeShop(input.shop);
  if (!shop) throw validationFailed("Enter the store's myshopify.com address, e.g. acme.myshopify.com");
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const state: InstallState = {
    nonce: randomBytes(16).toString("hex"),
    orgSlug: input.orgSlug,
    brandId,
    userId: ctx.userId,
    shop,
    issuedAt: Date.now(),
  };
  return {
    url: installUrl({ shop, clientId: app.clientId, redirectUri: input.redirectUri, state: state.nonce }),
    state,
  };
}

/**
 * Step 2 (the OAuth callback): verifies Shopify's HMAC, the nonce against the cookie state, the
 * shop and the member, exchanges the code for an offline token, reads the shop and its blogs, and
 * stores the connection with the token encrypted. Reconnecting the same shop updates it.
 */
export async function completeShopifyInstall(
  ctx: TenantContext,
  http: CmsHttp,
  query: URLSearchParams,
  state: InstallState | null,
) {
  assertPermission(ctx, "integration:manage");
  const app = shopifyAppConfig();
  if (!app) throw validationFailed("Shopify is not configured on this server");
  const shop = normalizeShop(query.get("shop") ?? "");
  const valid =
    state !== null &&
    verifyQueryHmac(query, app.clientSecret) &&
    query.get("state") === state.nonce &&
    shop === state.shop &&
    state.userId === ctx.userId &&
    Date.now() - state.issuedAt < STATE_TTL_MS;
  if (!valid || !shop)
    throw validationFailed("The Shopify connection could not be verified; start again from the Content page");

  const tokens = await exchangeCode(http, app, shop, query.get("code") ?? "");
  const { accessToken, scopes } = tokens;
  const info = await shopInfo(new ShopifyClient(shop, accessToken, http));
  const blog = info.blogs.nodes[0];
  if (!blog)
    throw validationFailed(
      "The store has no blog; create one in Shopify (Online Store → Blog posts) and connect again",
    );
  const config = {
    blogId: blog.id,
    blogHandle: blog.handle,
    blogTitle: blog.title,
    shopName: info.shop.name,
    primaryDomain: info.shop.primaryDomain.url,
    scopes,
  };
  const siteUrl = `https://${shop}`;

  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, state.brandId);
    const existing = await tx.cmsConnection.findFirst({ where: { brandId: state.brandId, kind: "shopify", siteUrl } });
    const data = {
      secret: sealTokens(ctx.organizationId, tokens),
      username: info.shop.name.slice(0, 100),
      config: toJson(config),
      status: "ok",
      statusMessage: `Connected to ${info.shop.name}; articles go to the “${blog.title}” blog`,
      verifiedAt: new Date(),
    };
    const connection = existing
      ? await tx.cmsConnection.update({ where: { id: existing.id }, data, select: CONNECTION_FIELDS })
      : await tx.cmsConnection.create({
          data: {
            ...data,
            organizationId: ctx.organizationId,
            brandId: state.brandId,
            kind: "shopify",
            siteUrl,
            createdById: ctx.userId,
          },
          select: CONNECTION_FIELDS,
        });
    await recordAudit(tx, ctx, {
      action: "content.cms_connected",
      targetType: "cms_connection",
      targetId: connection.id,
      metadata: {
        kind: "shopify",
        shop,
        tokenFingerprint: createHash("sha256").update(accessToken).digest("hex").slice(0, 12),
      },
    });
    return { connection, brandId: state.brandId };
  });
}
