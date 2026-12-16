import { randomBytes } from "node:crypto";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import {
  beginSpendInstall,
  completeSpendInstall,
  getSpendConnection,
  linkSpendAccount,
  spendSyncJob,
} from "@statwide/domain/ads";
import { createBrand } from "@statwide/domain/brands";
import { setCmsHttpOverride, type CmsRequest } from "@statwide/domain/content";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import { getChannelResults } from "@statwide/domain/results";
import { createTrackingSite } from "@statwide/domain/revenue";
import { executeDelivery } from "@statwide/jobs";
import { resolveTenantById } from "@statwide/tenancy";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

let org: TenantFixture;
let brandId: string;
let queue: RecordingQueue;
let calls: CmsRequest[];
const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === spendSyncJob.name)!;
const reply = (status: number, body: unknown) => Promise.resolve({ status, body: JSON.stringify(body) });
const today = new Date().toISOString().slice(0, 10);

function fake(request: CmsRequest) {
  calls.push(request);
  const url = new URL(request.url);
  if (url.host === "oauth2.googleapis.com" || url.host === "www.linkedin.com")
    return reply(200, { access_token: "ads-access-token-1234", expires_in: 3600, refresh_token: "ads-refresh-1234" });
  if (url.pathname.endsWith("customers:listAccessibleCustomers"))
    return reply(200, { resourceNames: ["customers/1112223333", "customers/9990001111"] });
  if (url.pathname.endsWith("googleAds:search")) {
    const query = JSON.parse(request.body ?? "{}") as { query: string; pageToken?: string };
    if (query.query.includes("FROM customer"))
      return reply(200, {
        results: [
          url.pathname.includes("9990001111")
            ? { customer: { descriptiveName: "Manager", currencyCode: "INR", manager: true } }
            : { customer: { descriptiveName: "Acme Search", currencyCode: "INR", manager: false } },
        ],
      });
    return query.pageToken
      ? reply(200, {
          results: [
            {
              campaign: { name: "Brand" },
              segments: { date: today },
              metrics: { costMicros: "500000", impressions: "10", clicks: "1" },
            },
          ],
        })
      : reply(200, {
          nextPageToken: "p2",
          results: [
            {
              campaign: { name: "Brand" },
              segments: { date: today },
              metrics: { costMicros: "1500000", impressions: "90", clicks: "4", conversions: 2, conversionsValue: 300 },
            },
          ],
        });
  }
  if (url.pathname === "/rest/adAccounts")
    return reply(200, { elements: [{ id: 5551, name: "Acme B2B", currency: "USD" }] });
  if (url.pathname === "/rest/adAccounts/5551/adCampaigns")
    return reply(200, { elements: [{ id: 77, name: "CMO retargeting" }] });
  if (url.pathname === "/rest/adAnalytics") {
    const [y, m, d] = today.split("-").map(Number);
    return reply(200, {
      elements: [
        {
          pivotValues: ["urn:li:sponsoredCampaign:77"],
          dateRange: { start: { year: y, month: m, day: d } },
          costInLocalCurrency: "123.45",
          impressions: 1000,
          clicks: 12,
          externalWebsiteConversions: 3,
        },
      ],
    });
  }
  return reply(404, {});
}

async function connect(platform: "google_ads" | "linkedin") {
  const { state } = await beginSpendInstall(org.ctx, platform, brandId, {
    orgSlug: "x",
    redirectUri: "https://app.test/cb",
  });
  await completeSpendInstall(org.ctx, fake, new URLSearchParams({ code: "c", state: state.nonce }), state);
}
async function drain() {
  for (const envelope of queue.sent.splice(0))
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 });
}

beforeAll(() => {
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  Object.assign(process.env, {
    GOOGLE_OAUTH_CLIENT_ID: "g-id",
    GOOGLE_OAUTH_CLIENT_SECRET: "g-secret",
    GOOGLE_ADS_DEVELOPER_TOKEN: "dev-token-abc",
    LINKEDIN_CLIENT_ID: "li-id",
    LINKEDIN_CLIENT_SECRET: "li-secret",
  });
});
afterAll(() => {
  for (const k of [
    "SECRETS_ENCRYPTION_KEY",
    "GOOGLE_OAUTH_CLIENT_ID",
    "GOOGLE_OAUTH_CLIENT_SECRET",
    "GOOGLE_ADS_DEVELOPER_TOKEN",
    "LINKEDIN_CLIENT_ID",
    "LINKEDIN_CLIENT_SECRET",
  ])
    delete process.env[k];
});
beforeEach(async () => {
  await resetDatabase();
  calls = [];
  queue = recordingQueue();
  setCmsHttpOverride(fake);
  org = await createTenant("Ads Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" });
});
afterEach(() => setCmsHttpOverride(undefined));

describe("live ad spend (C3.1 Google Ads, C3.4 LinkedIn Ads)", () => {
  it("links a Google Ads account (managers hidden) and syncs paged daily spend into Results", async () => {
    await connect("google_ads");
    const overview = await getSpendConnection(org.ctx, brandId, "google_ads", fake);
    expect(overview.linkable).toEqual([{ externalId: "1112223333", name: "Acme Search", currency: "INR" }]);
    await linkSpendAccount(org.ctx, brandId, "google_ads", "1112223333", queue, fake);
    await expect(linkSpendAccount(org.ctx, brandId, "google_ads", "9990001111", queue, fake)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await drain();
    const [day] = await getOwnerDb().adCampaignDay.findMany();
    // Two pages for the same campaign and day are added together.
    expect(day).toMatchObject({ campaign: "Brand", costMicros: 2_000_000n, impressions: 100, clicks: 5 });
    const search = calls.find((c) => c.url.endsWith("googleAds:search"))!;
    expect(search.headers).toMatchObject({
      "developer-token": "dev-token-abc",
      authorization: "Bearer ads-access-token-1234",
    });
    const results = await getChannelResults(org.ctx, brandId, { days: 7 });
    expect(results.rows.find((r) => r.key === "paid:google_ads")?.spend).toEqual({ INR: 2_000_000n });
  });

  it("syncs LinkedIn campaign analytics with campaign names, and is limited to integration admins", async () => {
    await connect("linkedin");
    await linkSpendAccount(org.ctx, brandId, "linkedin", "5551", queue, fake);
    await drain();
    expect(await getOwnerDb().adCampaignDay.findMany()).toEqual([
      expect.objectContaining({ campaign: "CMO retargeting", costMicros: 123_450_000n, clicks: 12 }),
    ]);
    const analytics = calls.find((c) => c.url.includes("/rest/adAnalytics"))!;
    expect(analytics.headers["LinkedIn-Version"]).toMatch(/^\d{6}$/);
    expect(analytics.url).toContain("accounts=List(urn%3Ali%3AsponsoredAccount%3A5551)");
    const m = await seedUser("Member");
    await seedMembership(org.organizationId, m.id, "member");
    const member = await resolveTenantById(m.id, org.organizationId);
    await expect(
      beginSpendInstall(member, "linkedin", brandId, { orgSlug: "x", redirectUri: "https://a" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
