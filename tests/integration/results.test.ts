import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import { recordLead, updateLeadStatus } from "@statwide/domain/leads";
import { getChannelResults } from "@statwide/domain/results";
import { createTrackingSite, recordTrackingEvent } from "@statwide/domain/revenue";
import { resolveTenantById } from "@statwide/tenancy";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

let org: TenantFixture;
let brandId: string;
let key: string;
const ORIGIN = "https://www.acme.com";

const visit = (anon: string, url: string, referrer: string | null) =>
  recordTrackingEvent({ k: key, a: anon, t: "pageview", u: url, r: referrer }, { origin: ORIGIN });
const lead = (anon: string, email: string) =>
  recordLead({ k: key, a: anon, u: `${ORIGIN}/contact`, email }, { origin: ORIGIN });

beforeEach(async () => {
  await resetDatabase();
  org = await createTenant("Results Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" })).publicKey;
});

describe("results by source (RES-01)", () => {
  it("joins visits, leads and imported ad spend per source", async () => {
    await visit("visitor-ai-00001", `${ORIGIN}/`, "https://chatgpt.com/");
    const won = await lead("visitor-ai-00001", "ann@buyer.test");
    await updateLeadStatus(org.ctx, won.leadId!, "won");
    await visit("visitor-meta-0001", `${ORIGIN}/?utm_source=facebook&utm_medium=cpc`, null);
    await lead("visitor-meta-0001", "bob@buyer.test");
    await visit("visitor-meta-0002", `${ORIGIN}/?fbclid=abc&utm_source=fb`, null);
    await lead("visitor-meta-0002", "cy@buyer.test");
    await visit("visitor-seo-00001", `${ORIGIN}/`, "https://www.google.com/");

    const db = getOwnerDb();
    const account = await db.adAccount.create({
      data: { organizationId: org.organizationId, brandId, platform: "meta", name: "Meta", currency: "INR" },
    });
    const imported = await db.adImport.create({
      data: { organizationId: org.organizationId, accountId: account.id, filename: "meta.csv", rows: 1 },
    });
    await db.adCampaignDay.create({
      data: {
        organizationId: org.organizationId,
        accountId: account.id,
        importId: imported.id,
        campaign: "Demo",
        day: new Date(new Date().toISOString().slice(0, 10)),
        impressions: 1000,
        clicks: 40,
        costMicros: 6_000_000_000n,
        conversions: 2,
      },
    });

    const data = await getChannelResults(org.ctx, brandId, { days: 30 });
    const by = Object.fromEntries(data.rows.map((r) => [r.key, r]));
    expect(by["ai:ChatGPT"]).toMatchObject({ visits: 1, leads: 1, won: 1, spend: {} });
    expect(by["paid:meta"]).toMatchObject({
      visits: 2,
      leads: 2,
      currency: "INR",
      spend: { INR: 6_000_000_000n },
      costPerLeadMicros: 3_000_000_000n,
    });
    expect(by.search).toMatchObject({ visits: 1, leads: 0 });
    expect(data.totals).toMatchObject({ visits: 4, leads: 3, aiLeads: 1, orders: 0 });
  });

  it("is limited to members with revenue access and to the organization", async () => {
    const v = await seedUser("Viewer");
    await seedMembership(org.organizationId, v.id, "viewer");
    const viewer = await resolveTenantById(v.id, org.organizationId);
    await expect(getChannelResults(viewer, brandId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await visit("visitor-ai-00002", `${ORIGIN}/`, "https://chatgpt.com/");
    const other = await createTenant("Other Org");
    const theirs = await getChannelResults(other.ctx, brandId);
    expect(theirs).toMatchObject({ tracking: false, rows: [] });
  });
});
