import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import {
  createReportLink,
  getAgencyOverview,
  getSharedReport,
  removeReportDomain,
  reportDomainOrganization,
  setReportDomain,
  verifyReportDomain,
  type DnsResolver,
} from "@statwide/domain/client-reports";
import { resolveTenantById } from "@statwide/tenancy";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

let agency: TenantFixture;
let other: TenantFixture;
const dns = (records: Record<string, { cname?: string[]; a?: string[] }>): DnsResolver => ({
  cname: (h) => (records[h]?.cname ? Promise.resolve(records[h].cname) : Promise.reject(new Error("ENODATA"))),
  a: (h) => (records[h]?.a ? Promise.resolve(records[h].a) : Promise.reject(new Error("ENODATA"))),
});

beforeAll(() => {
  process.env.APP_URL = "https://aeo.statwide.test";
});
afterAll(() => {
  delete process.env.APP_URL;
});
beforeEach(async () => {
  await resetDatabase();
  agency = await createTenant("Growth Agency");
  other = await createTenant("Other Agency");
});

describe("agency report domains (A17)", () => {
  it("serves only the agency's own links on its verified domain", async () => {
    const brandId = (await createBrand(agency.ctx, { name: "Snitch", domain: "snitch.com" })).id;
    const link = await createReportLink(agency.ctx, brandId, { name: "Client" });
    const otherLink = await createReportLink(
      other.ctx,
      (await createBrand(other.ctx, { name: "Zed", domain: "zed.com" })).id,
      { name: "Zed team" },
    );

    await expect(setReportDomain(agency.ctx, { domain: "reports.aeo.statwide.test" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(setReportDomain(agency.ctx, { domain: "agency.com" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(await setReportDomain(agency.ctx, { domain: "https://Reports.Agency.com/x" })).toMatchObject({
      domain: "reports.agency.com",
      verifiedAt: null,
    });
    await expect(setReportDomain(other.ctx, { domain: "reports.agency.com" })).rejects.toMatchObject({
      code: "CONFLICT",
    });

    // Not verified: no certificate, nothing served.
    expect(await reportDomainOrganization("reports.agency.com")).toBeNull();
    await expect(
      verifyReportDomain(agency.ctx, dns({ "reports.agency.com": { cname: ["elsewhere.net."] } })),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await verifyReportDomain(agency.ctx, dns({ "reports.agency.com": { cname: ["aeo.statwide.test."] } }));
    const orgId = await reportDomainOrganization("REPORTS.agency.com:443");
    expect(orgId).toBe(agency.organizationId);

    expect(await getSharedReport(link.token, new Date(), { organizationId: orgId! })).toMatchObject({
      brandName: "Snitch",
    });
    expect(await getSharedReport(otherLink.token, new Date(), { organizationId: orgId! })).toBeNull();

    await removeReportDomain(agency.ctx);
    expect(await reportDomainOrganization("reports.agency.com")).toBeNull();
  });

  it("verifies by matching A records too, and is admin-only", async () => {
    await setReportDomain(agency.ctx, { domain: "r.agency.com" });
    await verifyReportDomain(
      agency.ctx,
      dns({ "aeo.statwide.test": { a: ["15.252.26.28"] }, "r.agency.com": { a: ["15.252.26.28"] } }),
    );
    expect(await reportDomainOrganization("r.agency.com")).toBe(agency.organizationId);
    const m = await seedUser("Member");
    await seedMembership(agency.organizationId, m.id, "member");
    await expect(
      setReportDomain(await resolveTenantById(m.id, agency.organizationId), { domain: "x.agency.com" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("agency view (A17)", () => {
  it("lists brands across the person's organizations, with revenue only where their role allows", async () => {
    const a = (await createBrand(agency.ctx, { name: "Alpha", domain: "alpha.com" })).id;
    await createBrand(other.ctx, { name: "Beta", domain: "beta.com" });
    // The agency owner is a viewer in the other organization.
    await seedMembership(other.organizationId, agency.userId, "viewer");
    const db = getOwnerDb();
    const prompt = await db.prompt.create({
      data: { organizationId: agency.organizationId, brandId: a, text: "best alpha tools" },
    });
    const run = await db.promptRun.create({
      data: {
        organizationId: agency.organizationId,
        brandId: a,
        promptId: prompt.id,
        engine: "gemini",
        status: "succeeded",
      },
    });
    const snapshot = await db.answerSnapshot.create({
      data: {
        organizationId: agency.organizationId,
        brandId: a,
        promptRunId: run.id,
        engine: "gemini",
        model: "m",
        collectionMethod: "api_model",
        country: "US",
        answerText: "Alpha",
        rawStorageKey: "k",
        collectedAt: new Date(),
      },
    });
    await db.brandMention.create({
      data: {
        organizationId: agency.organizationId,
        snapshotId: snapshot.id,
        entityName: "Alpha",
        position: 1,
        firstOffset: 0,
        occurrences: 1,
        matchedText: "Alpha",
      },
    });

    const rows = await getAgencyOverview(agency.userId);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          brandName: "Alpha",
          organizationName: "Growth Agency",
          answers: 1,
          mentionRate: 1,
          aiLeads: 0,
        }),
        expect.objectContaining({
          brandName: "Beta",
          organizationName: "Other Agency",
          answers: 0,
          mentionRate: null,
          aiVisits: null,
          aiLeads: null,
        }),
      ]),
    );
    expect(await getAgencyOverview(other.userId)).toEqual([expect.objectContaining({ brandName: "Beta" })]);
  });
});
