import { createHmac, randomBytes } from "node:crypto";
import { FixtureContentWriter, setContentWriterOverride } from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import {
  beginShopifyInstall,
  completeShopifyInstall,
  createDocument,
  decideReview,
  handleShopifyWebhook,
  listCatalog,
  requestCatalogSync,
  requestDraft,
  requestPublication,
  requestReview,
  setCmsHttpOverride,
  shopifyClientFor,
  type CmsHttp,
} from "@acknowleg/domain/content";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeShopify } from "../setup/fake-shopify";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const SECRET = "shpss_integration_secret";
let org: TenantFixture;
let member: TenantContext;
let brandId: string;
let shop: ReturnType<typeof fakeShopify>;
let routes: Map<string, CmsHttp>;

const http: CmsHttp = (request) => {
  const route = routes.get(new URL(request.url).hostname);
  return route ? route(request) : Promise.reject(new Error("unknown host"));
};

async function run<T>(request: (q: ReturnType<typeof recordingQueue>) => Promise<T>): Promise<T> {
  const queue = recordingQueue();
  const result = await request(queue);
  for (const envelope of queue.sent) {
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 }).catch(() => undefined);
  }
  return result;
}

/** Simulates the merchant approving the install: Shopify redirects back with a signed query. */
function callback(state: { nonce: string; shop: string }, overrides: Record<string, string> = {}) {
  const params = new URLSearchParams({
    code: "good-code",
    shop: state.shop,
    state: state.nonce,
    timestamp: "1767225600",
    ...overrides,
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
  shop = fakeShopify("acme.myshopify.com", { products: 150 });
  routes = new Map([["acme.myshopify.com", shop.http]]);
  setCmsHttpOverride(http);
  setContentWriterOverride(new FixtureContentWriter());
  org = await createTenant("Shopify Org");
  const user = await seedUser("Writer");
  await seedMembership(org.organizationId, user.id, "member");
  member = await resolveTenantById(user.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.example" })).id;
});

afterEach(() => {
  setCmsHttpOverride(undefined);
  setContentWriterOverride(undefined);
});

describe("Shopify", () => {
  it("connects through OAuth, storing the token encrypted with the store's blog", async () => {
    const { url, state } = await beginShopifyInstall(org.ctx, brandId, {
      shop: "Acme",
      orgSlug: "x",
      redirectUri: "https://app.example/cb",
    });
    expect(url).toContain(
      "https://acme.myshopify.com/admin/oauth/authorize?client_id=client-id&scope=write_content%2Cread_products",
    );
    const { connection } = await completeShopifyInstall(org.ctx, http, callback(state), state);
    expect(connection).toMatchObject({
      kind: "shopify",
      siteUrl: "https://acme.myshopify.com",
      status: "ok",
      username: "Acme Store",
    });
    expect(connection.config).toMatchObject({
      blogId: "gid://shopify/Blog/1",
      primaryDomain: "https://shop.acme.example",
    });
    const row = await getOwnerDb().cmsConnection.findUniqueOrThrow({ where: { id: connection.id } });
    expect(row.secret).not.toContain(shop.token);
    expect(row.secret).not.toContain(shop.refreshToken);
    expect(JSON.stringify(await getOwnerDb().auditLog.findMany())).not.toContain(shop.token);

    // Reconnecting the same store updates the connection instead of adding another.
    await connect(org.ctx, brandId, "acme.myshopify.com");
    expect(await getOwnerDb().cmsConnection.count()).toBe(1);
  });

  it("rejects forged, replayed or mismatched callbacks and non-admins", async () => {
    const { state } = await beginShopifyInstall(org.ctx, brandId, {
      shop: "acme",
      orgSlug: "x",
      redirectUri: "https://app.example/cb",
    });
    const forged = callback(state);
    forged.set("code", "attacker-code");
    await expect(completeShopifyInstall(org.ctx, http, forged, state)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(
      completeShopifyInstall(org.ctx, http, callback(state, { state: "other-nonce" }), state),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(completeShopifyInstall(org.ctx, http, callback(state), null)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const admin = await seedUser("Other admin");
    await seedMembership(org.organizationId, admin.id, "admin");
    const otherAdmin = await resolveTenantById(admin.id, org.organizationId);
    await expect(completeShopifyInstall(otherAdmin, http, callback(state), state)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(
      beginShopifyInstall(member, brandId, { shop: "acme", orgSlug: "x", redirectUri: "https://app.example/cb" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      beginShopifyInstall(org.ctx, brandId, { shop: "evil.com", orgSlug: "x", redirectUri: "https://app.example/cb" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await getOwnerDb().cmsConnection.count()).toBe(0);
  });

  it("publishes approved content as a blog article, updates the same article and schedules", async () => {
    const connection = await connect(org.ctx, brandId, "acme.myshopify.com");
    const document = await createDocument(member, brandId, { type: "faq", title: "Acme sizing guide" });
    await run((q) => requestDraft(member, q, brandId, document.id));
    const review = await requestReview(member, brandId, document.id);
    await decideReview(org.ctx, brandId, document.id, review.id, { decision: "approved" });

    await run((q) =>
      requestPublication(org.ctx, q, brandId, document.id, { connectionId: connection.id, mode: "draft" }),
    );
    expect(shop.articles).toMatchObject([
      { id: "gid://shopify/Article/1", title: "Acme sizing guide", isPublished: false },
    ]);
    let publication = await getOwnerDb().contentPublication.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    expect(publication).toMatchObject({
      status: "succeeded",
      remoteRef: "gid://shopify/Article/1",
      action: "created",
      remoteStatus: "draft",
      remoteUrl: "https://shop.acme.example/blogs/news/acme-sizing-guide",
    });

    await run((q) =>
      requestPublication(org.ctx, q, brandId, document.id, { connectionId: connection.id, mode: "publish" }),
    );
    expect(shop.articles).toHaveLength(1);
    expect(shop.articles[0]!.isPublished).toBe(true);
    publication = await getOwnerDb().contentPublication.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    expect(publication).toMatchObject({ action: "updated", remoteStatus: "published" });

    // Deleted in Shopify: the next publication creates a new article.
    shop.articles.length = 0;
    await run((q) =>
      requestPublication(org.ctx, q, brandId, document.id, { connectionId: connection.id, mode: "publish" }),
    );
    expect(shop.articles).toHaveLength(1);
    expect((await getOwnerDb().contentPublication.findFirstOrThrow({ orderBy: { createdAt: "desc" } })).action).toBe(
      "created",
    );
  });

  it("syncs the catalog in pages and removes products deleted in the store", async () => {
    const connection = await connect(org.ctx, brandId, "acme.myshopify.com");
    await run((q) => requestCatalogSync(org.ctx, q, brandId, connection.id));
    let catalog = await listCatalog(member, brandId);
    expect(catalog.total).toBe(150);
    expect(catalog.products[0]).toMatchObject({ title: "Product 0", status: "active", currency: "USD" });
    shop.products.splice(100);
    // A second "Sync now" within the same minute is treated as a double click; a minute later it runs.
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 61_000);
    try {
      await run((q) => requestCatalogSync(org.ctx, q, brandId, connection.id));
    } finally {
      vi.restoreAllMocks();
    }
    catalog = await listCatalog(member, brandId);
    expect(catalog.total).toBe(100);
  });

  it("refreshes the hourly token once under concurrency, rotates it, and asks to reconnect when revoked", async () => {
    const connection = await connect(org.ctx, brandId, "acme.myshopify.com");
    const firstRefresh = shop.refreshToken;
    const read = () => getOwnerDb().cmsConnection.findUniqueOrThrow({ where: { id: connection.id } });
    const hourLater = Date.now() + 3_600_000;
    shop.expireAccessToken();
    vi.spyOn(Date, "now").mockReturnValue(hourLater);
    try {
      const stale = await read();
      // Two jobs needing the store at once: the row lock lets exactly one refresh happen.
      await Promise.all([shopifyClientFor(org.organizationId, stale), shopifyClientFor(org.organizationId, stale)]);
      expect(shop.refreshes).toEqual([firstRefresh]);
      expect((await read()).secret).not.toContain(shop.refreshToken);
      await run((q) => requestCatalogSync(org.ctx, q, brandId, connection.id));
      expect((await listCatalog(member, brandId)).total).toBe(150);
      expect(shop.refreshes).toHaveLength(1);

      // Shopify revokes the refresh token: the pair is cleared and the store must be reconnected.
      shop.expireAccessToken();
      shop.revokeRefreshToken();
      vi.spyOn(Date, "now").mockReturnValue(hourLater + 3_600_000);
      await expect(shopifyClientFor(org.organizationId, await read())).rejects.toThrow(/reconnect/);
      expect(await read()).toMatchObject({ secret: null, status: "failed" });
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("handles uninstall and shop redaction for that shop only", async () => {
    const mine = await connect(org.ctx, brandId, "acme.myshopify.com");
    await run((q) => requestCatalogSync(org.ctx, q, brandId, mine.id));
    const other = await createTenant("Other Org");
    const otherBrand = await createBrand(other.ctx, { name: "Beta", domain: "beta.example" });
    routes.set("beta.myshopify.com", fakeShopify("beta.myshopify.com").http);
    const theirs = await connect(other.ctx, otherBrand.id, "beta.myshopify.com");

    expect(await handleShopifyWebhook("app/uninstalled", "acme.myshopify.com")).toEqual({ connections: 1 });
    expect(await getOwnerDb().cmsConnection.findUniqueOrThrow({ where: { id: mine.id } })).toMatchObject({
      status: "disconnected",
      secret: null,
    });
    expect(await getOwnerDb().cmsConnection.findUniqueOrThrow({ where: { id: theirs.id } })).toMatchObject({
      status: "ok",
    });
    expect(await getOwnerDb().catalogProduct.count()).toBe(150);

    await handleShopifyWebhook("shop/redact", "acme.myshopify.com");
    expect(await getOwnerDb().catalogProduct.count()).toBe(0);
    await expect(handleShopifyWebhook("shop/redact", "not a shop")).rejects.toBeDefined();
  });
});
