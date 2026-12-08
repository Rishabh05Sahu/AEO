import { gzipSync } from "node:zlib";
import { withTenant } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { getPageInventory, requestPageInventory, setWebsiteFetcherOverride } from "@acknowleg/domain/website";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "website.page-inventory")!;
const encode = (text: string) => new TextEncoder().encode(text);
const urlset = (...locs: string[]) =>
  `<urlset>${locs.map((loc) => `<url><loc>${loc}</loc><lastmod>2026-11-01</lastmod></url>`).join("")}</urlset>`;

let site: Record<string, Uint8Array>;
const fetched: string[] = [];
let org: TenantFixture;
let brandId: string;
let queue: ReturnType<typeof recordingQueue>;

async function inventory(advanceMs = 0) {
  if (advanceMs) vi.spyOn(Date, "now").mockReturnValue(Date.now() + advanceMs);
  queue.sent.length = 0;
  await requestPageInventory(org.ctx, queue, brandId);
  for (const envelope of queue.sent) await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 1 });
}

beforeEach(async () => {
  await resetDatabase();
  fetched.length = 0;
  site = {
    "https://acme.com/robots.txt": encode("User-agent: *\nAllow: /\nSitemap: https://acme.com/sitemap_index.xml"),
    "https://acme.com/sitemap_index.xml": encode(
      `<sitemapindex><sitemap><loc>https://acme.com/pages.xml.gz</loc></sitemap>
       <sitemap><loc>https://evil.example/s.xml</loc></sitemap>
       <sitemap><loc>https://acme.com/missing.xml</loc></sitemap></sitemapindex>`,
    ),
    "https://acme.com/pages.xml.gz": gzipSync(
      urlset(
        "https://acme.com/",
        "https://acme.com/pricing",
        "https://www.acme.com/blog/post-1",
        "https://other.com/x",
      ),
    ),
  };
  setWebsiteFetcherOverride(async (url) => {
    fetched.push(url);
    const body = site[url];
    return { status: body ? 200 : 404, finalUrl: url, body: body ?? encode("not found") };
  });
  org = await createTenant("Website Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  queue = recordingQueue();
});

afterEach(() => {
  setWebsiteFetcherOverride(undefined);
  vi.restoreAllMocks();
});

describe("page inventory", () => {
  it("follows robots.txt and on-site index entries, reads gzip and classifies pages by URL", async () => {
    await inventory();
    expect(fetched).not.toContain("https://evil.example/s.xml");

    const result = await getPageInventory(org.ctx, brandId);
    expect(result.latest?.status).toBe("succeeded");
    expect(result.current?.output).toMatchObject({
      pages: 3,
      offSite: 1,
      firstInventory: true,
      newPages: 0,
      truncated: false,
      byType: { homepage: 1, pricing: 1, blog: 1 },
    });
    expect(result.current?.output.files.find((f) => f.url.endsWith("missing.xml"))).toMatchObject({
      error: "HTTP 404",
    });
    expect(result.counts).toEqual([
      { pageType: "homepage", pages: 1 },
      { pageType: "pricing", pages: 1 },
      { pageType: "blog", pages: 1 },
    ]);
    expect((await getPageInventory(org.ctx, brandId, { pageType: "pricing" })).pages.map((p) => p.url)).toEqual([
      "https://acme.com/pricing",
    ]);
  });

  it("tracks new and removed pages across runs", async () => {
    await inventory();
    site["https://acme.com/pages.xml.gz"] = gzipSync(
      urlset("https://acme.com/", "https://acme.com/compare/acme-vs-rival"),
    );
    await inventory(61_000);

    const result = await getPageInventory(org.ctx, brandId);
    expect(result.current?.output).toMatchObject({ pages: 2, newPages: 1, firstInventory: false });
    expect(result.pages.map((p) => p.url)).toEqual(["https://acme.com/", "https://acme.com/compare/acme-vs-rival"]);
    expect(await getOwnerDb().websitePage.count()).toBe(4); // removed pages are kept, just no longer current
  });

  it("falls back to /sitemap.xml, and fails without hiding the last good inventory", async () => {
    site["https://acme.com/robots.txt"] = encode("User-agent: *\nDisallow:");
    site["https://acme.com/sitemap.xml"] = encode(urlset("https://acme.com/docs/start"));
    await inventory();
    expect((await getPageInventory(org.ctx, brandId)).current?.output).toMatchObject({
      usedDefaultLocation: true,
      pages: 1,
    });

    delete site["https://acme.com/sitemap.xml"];
    await inventory(61_000);
    const result = await getPageInventory(org.ctx, brandId);
    expect(result.latest).toMatchObject({ status: "failed" });
    expect(result.latest?.errorMessage).toMatch(/No readable XML sitemap found/);
    expect(result.pages.map((p) => p.url)).toEqual(["https://acme.com/docs/start"]);
  });

  it("lets viewers read but not run, and isolates other tenants", async () => {
    await inventory();
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    expect((await getPageInventory(viewer, brandId)).pages).toHaveLength(3);
    await expect(requestPageInventory(viewer, queue, brandId)).rejects.toMatchObject({ code: "FORBIDDEN" });

    const other = await createTenant("Other Org");
    await expect(getPageInventory(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await withTenant(other.organizationId, (tx) => tx.websitePage.findMany())).toHaveLength(0);
  });
});
