import { createHmac, randomBytes } from "node:crypto";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { withTenant } from "@statwide/db";
import { createBrand } from "@statwide/domain/brands";
import {
  beginShopifyInstall,
  completeShopifyInstall,
  setCmsHttpOverride,
  type CmsHttp,
} from "@statwide/domain/content";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import { requestOrderSync } from "@statwide/domain/orders";
import { getConversion } from "@statwide/domain/conversion";
import { getChannelResults } from "@statwide/domain/results";
import { executeDelivery } from "@statwide/jobs";
import { resolveTenantById, type TenantContext } from "@statwide/tenancy";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fakeShopify, type FakeOrder } from "../setup/fake-shopify";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const SECRET = "shpss_orders_secret";
let org: TenantFixture;
let brandId: string;
let routes: Map<string, CmsHttp>;
const http: CmsHttp = (request) => {
  const route = routes.get(new URL(request.url).hostname);
  return route ? route(request) : Promise.reject(new Error("unknown host"));
};

/** Delivers queued jobs and returns each job run's final status and output. */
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

function callback(state: { nonce: string; shop: string }) {
  const params = new URLSearchParams({
    code: "good-code",
    shop: state.shop,
    state: state.nonce,
    timestamp: "1767225600",
  });
  const message = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  params.set("hmac", createHmac("sha256", SECRET).update(message).digest("hex"));
  return params;
}

async function connect(ctx: TenantContext, brand: string, domain: string) {
  const { state } = await beginShopifyInstall(ctx, brand, {
    shop: domain,
    orgSlug: "x",
    redirectUri: "https://app.example/cb",
  });
  return (await completeShopifyInstall(ctx, http, callback(state), state)).connection;
}

const now = Date.now();
const order = (
  n: number,
  amount: string,
  journey: FakeOrder["customerJourneySummary"],
  extra: Partial<FakeOrder> = {},
) => ({
  id: `gid://shopify/Order/${n}`,
  name: `#${1000 + n}`,
  createdAt: new Date(now - n * 3_600_000).toISOString(),
  totalPriceSet: { shopMoney: { amount, currencyCode: "INR" } },
  customerJourneySummary: journey,
  ...extra,
});
const visit = (landingPage: string, referrerUrl: string | null = null) => ({
  landingPage,
  referrerUrl,
  utmParameters: null,
});

const ORDERS: FakeOrder[] = [
  order(1, "1499.00", { lastVisit: visit("https://snitch.com/products/tee", "https://chatgpt.com/") }),
  order(2, "2000.00", {
    firstVisit: visit("https://snitch.com/", "https://chatgpt.com/"),
    lastVisit: {
      landingPage: "https://snitch.com/sale",
      referrerUrl: null,
      utmParameters: { source: "chatgpt", medium: "cpc", campaign: "winter" },
    },
  }),
  order(3, "500.00", { lastVisit: visit("https://snitch.com/", "https://www.google.com/") }),
  order(4, "9999.00", { lastVisit: visit("https://snitch.com/", "https://chatgpt.com/") }, { test: true }),
  order(
    5,
    "3000.00",
    { lastVisit: visit("https://snitch.com/", "https://chatgpt.com/") },
    { cancelledAt: new Date().toISOString() },
  ),
  order(6, "750.00", null),
];

beforeAll(() => {
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.SHOPIFY_CLIENT_ID = "client-id";
  process.env.SHOPIFY_CLIENT_SECRET = SECRET;
});
afterAll(() => {
  for (const key of ["SECRETS_ENCRYPTION_KEY", "SHOPIFY_CLIENT_ID", "SHOPIFY_CLIENT_SECRET"]) delete process.env[key];
});
beforeEach(async () => {
  await resetDatabase();
  routes = new Map([["snitch.myshopify.com", fakeShopify("snitch.myshopify.com", { orders: ORDERS }).http]]);
  setCmsHttpOverride(http);
  org = await createTenant("Orders Org");
  brandId = (await createBrand(org.ctx, { name: "Snitch", domain: "snitch.com" })).id;
});
afterEach(() => setCmsHttpOverride(undefined));

describe("store orders attributed to AI assistants (ORD-01)", () => {
  it("syncs orders with their journey source and shows orders and revenue per source", async () => {
    const connection = await connect(org.ctx, brandId, "snitch.myshopify.com");
    const [job] = await run((q) => requestOrderSync(org.ctx, q, brandId, connection.id));
    expect(job).toMatchObject({ status: "succeeded", output: { orders: 5, fromAi: 3 } });

    const rows = await getOwnerDb().storeOrder.findMany({ orderBy: { name: "asc" } });
    expect(rows.map((r) => [r.name, r.channel, r.aiEngine])).toEqual([
      ["#1001", "ai", "ChatGPT"],
      ["#1002", "ai", "ChatGPT Ads"],
      ["#1003", "search", null],
      ["#1005", "ai", "ChatGPT"],
      ["#1006", "unknown", null],
    ]);
    expect(rows[1]).toMatchObject({ firstAiEngine: "ChatGPT", utmCampaign: "winter", totalMicros: 2_000_000_000n });
    expect(rows[3]?.cancelled).toBe(true);

    // A second sync updates in place.
    await run((q) => requestOrderSync(org.ctx, q, brandId, connection.id));
    expect(await getOwnerDb().storeOrder.count()).toBe(5);

    const results = await getChannelResults(org.ctx, brandId, { days: 30 });
    expect(results.storeConnections).toEqual([connection.id]);
    expect(results.rows.find((r) => r.key === "ai:ChatGPT")).toMatchObject({
      orders: 1,
      revenue: { INR: 1_499_000_000n },
    });
    expect(results.rows.find((r) => r.key === "ai:ChatGPT Ads")).toMatchObject({
      orders: 1,
      revenue: { INR: 2_000_000_000n },
    });
    expect(results.totals).toMatchObject({
      orders: 4,
      aiOrders: 2,
      aiRevenue: { INR: 3_499_000_000n },
      revenue: { INR: 4_749_000_000n },
    });
  });

  it("shows the conversion funnel per assistant, with ChatGPT Ads apart (CNV-01)", async () => {
    const connection = await connect(org.ctx, brandId, "snitch.myshopify.com");
    await run((q) => requestOrderSync(org.ctx, q, brandId, connection.id));
    const funnel = await getConversion(org.ctx, brandId, { days: 30 });
    expect(funnel.assistants.find((a) => a.assistant === "ChatGPT")).toMatchObject({
      orders: 1,
      adOrders: 1,
      revenue: { INR: 1_499_000_000n },
      adRevenue: { INR: 2_000_000_000n },
      answers: 0,
      mentionRate: null,
    });
    expect(funnel.totals).toMatchObject({ orders: 2, revenue: { INR: 3_499_000_000n } });
    // C1.5: AI orders are credited to the page their visit landed on.
    expect(funnel.landingPages.map((p) => [p.path, p.orders])).toEqual([
      ["/products/tee", 1],
      ["/sale", 1],
    ]);
    // Members see revenue; viewers do not (revenue:read starts at member).
    const member = await seedUser("Funnel member");
    await seedMembership(org.organizationId, member.id, "member");
    const memberFunnel = await getConversion(await resolveTenantById(member.id, org.organizationId), brandId);
    expect(memberFunnel.totals.orders).toBe(2);
    const viewer = await seedUser("Funnel viewer");
    await seedMembership(org.organizationId, viewer.id, "viewer");
    await expect(getConversion(await resolveTenantById(viewer.id, org.organizationId), brandId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const other = await createTenant("Other funnel org");
    await expect(getConversion(other.ctx, brandId)).rejects.toBeTruthy();
  });

  it("enforces permissions and tenancy", async () => {
    const connection = await connect(org.ctx, brandId, "snitch.myshopify.com");
    await run((q) => requestOrderSync(org.ctx, q, brandId, connection.id));
    const viewer = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewer.id, "viewer");
    const viewerCtx = await resolveTenantById(viewer.id, org.organizationId);
    await expect(requestOrderSync(viewerCtx, recordingQueue(), brandId, connection.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const other = await createTenant("Other Org");
    await expect(requestOrderSync(other.ctx, recordingQueue(), brandId, connection.id)).rejects.toBeTruthy();
    expect(await withTenant(other.organizationId, (tx) => tx.storeOrder.count())).toBe(0);
    expect(await withTenant(org.organizationId, (tx) => tx.storeOrder.count())).toBe(5);
  });

  it("connects a store that did not grant read_orders, and the order sync says to reconnect", async () => {
    routes.set("lite.myshopify.com", fakeShopify("lite.myshopify.com", { orders: ORDERS, grantOrders: false }).http);
    const connection = await connect(org.ctx, brandId, "lite.myshopify.com");
    const [job] = await run((q) => requestOrderSync(org.ctx, q, brandId, connection.id));
    expect(job?.status).toBe("failed");
    expect(JSON.stringify(job?.error)).toContain("read_orders");
    expect(await getOwnerDb().storeOrder.count()).toBe(0);
  });
});
