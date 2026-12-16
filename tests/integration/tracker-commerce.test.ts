import { getOwnerDb, resetDatabase } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import { getChannelResults } from "@statwide/domain/results";
import { createTrackingSite, recordTrackingEvent } from "@statwide/domain/revenue";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

let org: TenantFixture;
let brandId: string;
let key: string;
const ORIGIN = "https://www.acme.com";

const event = (anon: string, body: Record<string, unknown>) =>
  recordTrackingEvent({ k: key, a: anon, u: `${ORIGIN}/shop`, ...body }, { origin: ORIGIN });

beforeEach(async () => {
  await resetDatabase();
  org = await createTenant("Commerce Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" })).publicKey;
});

describe("store events from the tracking script (C1.7)", () => {
  it("counts cart and checkout visits and turns purchases into orders attributed to the AI visit", async () => {
    // First visit from Google, then a later visit from ChatGPT that buys.
    await event("visitor-buyer-001", { t: "pageview", r: "https://www.google.com/" });
    await getOwnerDb().trackedSession.updateMany({ data: { lastEventAt: new Date(Date.now() - 3_600_000) } });
    await event("visitor-buyer-001", { t: "pageview", r: "https://chatgpt.com/" });
    await event("visitor-buyer-001", { t: "commerce", n: "add_to_cart", v: 49.5, c: "usd" });
    await event("visitor-buyer-001", { t: "commerce", n: "begin_checkout", v: 49.5, c: "USD" });
    const bought = await event("visitor-buyer-001", { t: "commerce", n: "purchase", o: "1001", v: 49.5, c: "usd" });
    expect(bought.order).toBe("recorded");
    // A replay with another value never changes the recorded order.
    const replay = await event("visitor-buyer-001", { t: "commerce", n: "purchase", o: "1001", v: 1, c: "USD" });
    expect(replay.order).toBe("duplicate");
    // A visitor who only adds to cart.
    await event("visitor-cart-0002", { t: "pageview", r: "https://chatgpt.com/" });
    await event("visitor-cart-0002", { t: "commerce", n: "add_to_cart" });

    const [order, ...others] = await getOwnerDb().storeOrder.findMany();
    expect(others).toHaveLength(0);
    expect(order).toMatchObject({
      source: "tracker",
      connectionId: null,
      externalId: "1001",
      currency: "USD",
      totalMicros: 49_500_000n,
      channel: "ai",
      aiEngine: "ChatGPT",
      firstChannel: "search",
    });

    const results = await getChannelResults(org.ctx, brandId, { days: 30 });
    const chatgpt = results.rows.find((r) => r.key === "ai:ChatGPT")!;
    expect(chatgpt).toMatchObject({
      visits: 2,
      cartVisits: 2,
      checkoutVisits: 1,
      orders: 1,
      revenue: { USD: 49_500_000n },
    });
    expect(results.trackerOrders).toBe(true);
  });

  it("refuses incomplete purchases and ignores them when a store is connected", async () => {
    await event("visitor-buyer-003", { t: "pageview", r: "https://chatgpt.com/" });
    await expect(event("visitor-buyer-003", { t: "commerce", n: "purchase", v: 10, c: "USD" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(event("visitor-buyer-003", { t: "commerce", n: "refund" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    await getOwnerDb().cmsConnection.create({
      data: {
        organizationId: org.organizationId,
        brandId,
        kind: "shopify",
        siteUrl: "https://acme.myshopify.com",
        username: "acme",
        secret: "sealed",
      },
    });
    const outcome = await event("visitor-buyer-003", { t: "commerce", n: "purchase", o: "2002", v: 10, c: "USD" });
    // Shopify's own orders are authoritative: the page's report is a conversion only.
    expect(outcome.order).toBe("store_connected");
    expect(await getOwnerDb().storeOrder.count()).toBe(0);
    expect((await getOwnerDb().trackedSession.findFirst())?.conversions).toBe(1);
  });
});
