import { randomBytes } from "node:crypto";
import { getOwnerDb, resetDatabase } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import { createConnection, setCmsHttpOverride, type CmsHttp } from "@statwide/domain/content";
import { getConversion } from "@statwide/domain/conversion";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import { enableWooOrders, requestOrderSync, type WooOrder } from "@statwide/domain/orders";
import { getChannelResults } from "@statwide/domain/results";
import { executeDelivery } from "@statwide/jobs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const PASSWORD = "abcd efgh ijkl mnop qrst uvwx";
let org: TenantFixture;
let brandId: string;
let orders: WooOrder[];
let wooStatus: number;
let requests: URL[];

const attribution = (entry: string, referrer: string | null, utm: Record<string, string> = {}) => [
  { key: "_wc_order_attribution_source_type", value: referrer ? "referral" : "utm" },
  { key: "_wc_order_attribution_session_entry", value: entry },
  ...(referrer ? [{ key: "_wc_order_attribution_referrer", value: referrer }] : []),
  ...Object.entries(utm).map(([k, v]) => ({ key: `_wc_order_attribution_utm_${k}`, value: v })),
];
const order = (id: number, status: string, total: string, meta: WooOrder["meta_data"]): WooOrder => ({
  id,
  number: String(1000 + id),
  status,
  currency: "INR",
  total,
  date_created_gmt: new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 19),
  meta_data: meta,
});

/** Simulated WooCommerce REST API (wc/v3) behind WordPress application-password auth. */
const http: CmsHttp = (request) => {
  const url = new URL(request.url);
  requests.push(url);
  const auth = Buffer.from(`shop:${PASSWORD}`).toString("base64");
  if (request.headers.authorization !== `Basic ${auth}`) return Promise.resolve({ status: 401, body: "{}" });
  if (url.searchParams.get("rest_route") !== "/wc/v3/orders") return Promise.resolve({ status: 404, body: "{}" });
  if (wooStatus !== 200) return Promise.resolve({ status: wooStatus, body: '{"code":"rest_no_route"}' });
  const per = Number(url.searchParams.get("per_page"));
  const page = Number(url.searchParams.get("page"));
  return Promise.resolve({ status: 200, body: JSON.stringify(orders.slice((page - 1) * per, page * per)) });
};

async function run(request: (q: ReturnType<typeof recordingQueue>) => Promise<unknown>) {
  const queue = recordingQueue();
  await request(queue);
  const runs = [];
  for (const envelope of queue.sent) {
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 }).catch(() => undefined);
    runs.push(await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } }));
  }
  return runs;
}

beforeAll(() => {
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});
afterAll(() => {
  delete process.env.SECRETS_ENCRYPTION_KEY;
});
beforeEach(async () => {
  await resetDatabase();
  setCmsHttpOverride(http);
  requests = [];
  wooStatus = 200;
  orders = [];
  org = await createTenant("Woo Org");
  brandId = (await createBrand(org.ctx, { name: "Tees", domain: "tees.example" })).id;
});
afterEach(() => setCmsHttpOverride(undefined));

async function connectSite() {
  // Verification is not delivered here: the WordPress connection only needs to exist.
  const c = await createConnection(org.ctx, recordingQueue(), brandId, {
    siteUrl: "https://shop.tees.example",
    username: "shop",
    applicationPassword: PASSWORD,
  });
  return c.id;
}

describe("WooCommerce orders (ORD-02)", () => {
  it("syncs paid orders with their AI source through the WordPress connection", async () => {
    const id = await connectSite();
    expect((await getChannelResults(org.ctx, brandId)).wooCandidates.map((c) => c.id)).toEqual([id]);
    // Not a store until turned on.
    await expect(run((q) => requestOrderSync(org.ctx, q, brandId, id))).rejects.toMatchObject({ code: "NOT_FOUND" });

    orders = [
      order(1, "processing", "1499.00", attribution("https://shop.tees.example/products/tee", "https://chatgpt.com/")),
      order(
        2,
        "completed",
        "999.50",
        attribution("https://shop.tees.example/sale", null, { source: "google", medium: "cpc" }),
      ),
      order(3, "refunded", "500.00", attribution("https://shop.tees.example/", "https://chatgpt.com/")),
      order(4, "pending", "100.00", []),
      order(5, "completed", "250.00", [{ key: "_wc_order_attribution_source_type", value: "admin" }]),
      ...Array.from({ length: 100 }, (_, i) => order(10 + i, "completed", "10.00", [])),
    ];
    const [sync] = await run((q) => enableWooOrders(org.ctx, q, brandId, id));
    expect(sync).toMatchObject({ status: "succeeded", output: { orders: 104, fromAi: 2 } });
    expect(requests.some((u) => u.searchParams.get("page") === "2")).toBe(true);

    const stored = await getOwnerDb().storeOrder.findMany({ orderBy: { externalId: "asc" } });
    expect(stored.find((o) => o.externalId === "woo:1")).toMatchObject({
      name: "#1001",
      channel: "ai",
      aiEngine: "ChatGPT",
      landingPath: "/products/tee",
      totalMicros: 1_499_000_000n,
      cancelled: false,
    });
    expect(stored.find((o) => o.externalId === "woo:3")).toMatchObject({ cancelled: true });
    expect(stored.find((o) => o.externalId === "woo:4")).toBeUndefined();
    expect(stored.find((o) => o.externalId === "woo:5")).toMatchObject({ journeyKnown: false, channel: "unknown" });

    const results = await getChannelResults(org.ctx, brandId);
    expect(results.stores).toEqual([{ id, kind: "wordpress", siteUrl: "https://shop.tees.example" }]);
    expect(results.wooCandidates).toEqual([]);
    expect(results.totals).toMatchObject({ aiOrders: 1, aiRevenue: { INR: 1_499_000_000n } });
    const conversion = await getConversion(org.ctx, brandId);
    expect(conversion.landingPages.find((p) => p.path === "/products/tee")).toMatchObject({ orders: 1 });

    // A resync updates in place.
    orders[0] = { ...orders[0]!, status: "cancelled" };
    await run((q) => requestOrderSync(org.ctx, q, brandId, id));
    expect(await getOwnerDb().storeOrder.count()).toBe(104);
    expect(await getOwnerDb().storeOrder.findFirst({ where: { externalId: "woo:1" } })).toMatchObject({
      cancelled: true,
    });
  });

  it("explains a site without WooCommerce and stays admin-only", async () => {
    const id = await connectSite();
    wooStatus = 404;
    const [sync] = await run((q) => enableWooOrders(org.ctx, q, brandId, id));
    expect(sync!.status).toBe("failed");
    expect(JSON.stringify(sync!.error)).toContain("WooCommerce is not installed");

    const other = await createTenant("Other Org");
    await expect(run((q) => enableWooOrders(other.ctx, q, brandId, id))).rejects.toBeTruthy();
  });
});
