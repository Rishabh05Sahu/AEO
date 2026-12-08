import { handleShopifyWebhook, normalizeShop, shopifyAppConfig, verifyWebhookHmac } from "@acknowleg/domain/content";

/**
 * Shopify webhooks: app/uninstalled and the mandatory privacy topics (customers/data_request,
 * customers/redact, shop/redact). The raw body's HMAC is verified with the app secret before
 * anything is read; unknown or unsigned requests get 401.
 */
export async function POST(request: Request) {
  const app = shopifyAppConfig();
  const body = await request.text();
  if (!app || !verifyWebhookHmac(body, request.headers.get("x-shopify-hmac-sha256"), app.clientSecret)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const topic = request.headers.get("x-shopify-topic") ?? "";
  const shop = normalizeShop(request.headers.get("x-shopify-shop-domain") ?? "");
  if (!shop) return new Response("Bad request", { status: 400 });
  await handleShopifyWebhook(topic, shop);
  return new Response(null, { status: 200 });
}
