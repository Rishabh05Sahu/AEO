import { createHmac, timingSafeEqual } from "node:crypto";

/** Publish blog articles, and read products for the catalog (shopping visibility). */
export const SHOPIFY_SCOPES = ["write_content", "read_products", "read_orders"] as const;
/** Requested but not required: without read_orders the store connects and only order sync is unavailable. */
export const SHOPIFY_OPTIONAL_SCOPES: readonly string[] = ["read_orders"];

export interface ShopifyAppConfig {
  clientId: string;
  clientSecret: string;
}

/** The app's credentials from the Shopify Dev Dashboard, or null when not configured. */
export function shopifyAppConfig(env = process.env): ShopifyAppConfig | null {
  const clientId = env.SHOPIFY_CLIENT_ID?.trim();
  const clientSecret = env.SHOPIFY_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

const SHOP = /^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$/;

/** "acme", "acme.myshopify.com" or "https://acme.myshopify.com/admin" → "acme.myshopify.com"; anything else is rejected. */
export function normalizeShop(input: string): string | null {
  let value =
    input
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .split("/")[0] ?? "";
  if (/^[a-z0-9][a-z0-9-]*$/.test(value)) value = `${value}.myshopify.com`;
  return SHOP.test(value) ? value : null;
}

export function installUrl(input: { shop: string; clientId: string; redirectUri: string; state: string }) {
  const url = new URL(`https://${input.shop}/admin/oauth/authorize`);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("scope", SHOPIFY_SCOPES.join(","));
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("state", input.state);
  return url.toString();
}

const equal = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * Verifies the `hmac` Shopify adds to OAuth redirects: HMAC-SHA256 (hex) of the other query
 * parameters, sorted and joined as key=value&…, keyed with the app secret.
 */
export function verifyQueryHmac(params: URLSearchParams, secret: string): boolean {
  const hmac = params.get("hmac");
  if (!hmac) return false;
  const message = [...params.entries()]
    .filter(([key]) => key !== "hmac" && key !== "signature")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return equal(createHmac("sha256", secret).update(message).digest("hex"), hmac);
}

/** Verifies X-Shopify-Hmac-Sha256 on webhooks: base64 HMAC-SHA256 of the raw body. */
export function verifyWebhookHmac(rawBody: string, header: string | null, secret: string): boolean {
  if (!header) return false;
  return equal(createHmac("sha256", secret).update(rawBody, "utf8").digest("base64"), header);
}
