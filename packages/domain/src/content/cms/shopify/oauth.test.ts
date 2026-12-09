import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { installUrl, normalizeShop, verifyQueryHmac, verifyWebhookHmac } from "./oauth";

const SECRET = "shpss_test_secret";

describe("Shopify OAuth helpers", () => {
  it("accepts only myshopify.com shop domains", () => {
    expect(normalizeShop("acme")).toBe("acme.myshopify.com");
    expect(normalizeShop(" https://Acme-Store.myshopify.com/admin ")).toBe("acme-store.myshopify.com");
    for (const bad of [
      "evil.com",
      "acme.myshopify.com.evil.com",
      "acme.myshopify.com@evil.com",
      "-acme",
      "a b",
      "http://127.0.0.1",
    ]) {
      expect(normalizeShop(bad)).toBeNull();
    }
  });

  it("builds the install URL with the app's scopes and state", () => {
    const url = new URL(
      installUrl({ shop: "acme.myshopify.com", clientId: "cid", redirectUri: "https://app.example/cb", state: "n1" }),
    );
    expect(url.origin + url.pathname).toBe("https://acme.myshopify.com/admin/oauth/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "cid",
      scope: "write_content,read_products,read_orders",
      redirect_uri: "https://app.example/cb",
      state: "n1",
    });
  });

  it("verifies the callback HMAC over the sorted parameters and rejects tampering", () => {
    const params = new URLSearchParams({
      shop: "acme.myshopify.com",
      code: "abc",
      state: "n1",
      timestamp: "1767225600",
      host: "YWRtaW4",
    });
    const message = [...params.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${k}=${v}`)
      .join("&");
    params.set("hmac", createHmac("sha256", SECRET).update(message).digest("hex"));
    expect(verifyQueryHmac(params, SECRET)).toBe(true);
    const tampered = new URLSearchParams(params);
    tampered.set("shop", "evil.myshopify.com");
    expect(verifyQueryHmac(tampered, SECRET)).toBe(false);
    expect(verifyQueryHmac(params, "other-secret")).toBe(false);
    params.delete("hmac");
    expect(verifyQueryHmac(params, SECRET)).toBe(false);
  });

  it("verifies webhook signatures over the raw body", () => {
    const body = JSON.stringify({ shop_domain: "acme.myshopify.com" });
    const header = createHmac("sha256", SECRET).update(body, "utf8").digest("base64");
    expect(verifyWebhookHmac(body, header, SECRET)).toBe(true);
    expect(verifyWebhookHmac(`${body} `, header, SECRET)).toBe(false);
    expect(verifyWebhookHmac(body, null, SECRET)).toBe(false);
  });
});
