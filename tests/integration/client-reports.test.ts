import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { withReportToken } from "@statwide/db";
import { createHash } from "node:crypto";
import { createBrand } from "@statwide/domain/brands";
import {
  createReportLink,
  getSharedReport,
  listReportLinks,
  revokeReportLink,
  updateReportBranding,
} from "@statwide/domain/client-reports";
import { resolveTenantById } from "@statwide/tenancy";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

let org: TenantFixture;
let brandId: string;
const hash = (t: string) => createHash("sha256").update(t).digest("hex");

beforeEach(async () => {
  await resetDatabase();
  org = await createTenant("Growth Agency");
  brandId = (await createBrand(org.ctx, { name: "Snitch", domain: "snitch.com" })).id;
});

describe("client report links (A17)", () => {
  it("shows a white-label summary to anyone with the link, and nothing after revoking", async () => {
    await updateReportBranding(org.ctx, {
      name: "Growth Agency Ltd",
      color: "#1a73e8",
      logoUrl: "https://agency.example/logo.png",
    });
    const link = await createReportLink(org.ctx, brandId, { name: "Snitch team" });
    expect(link.token).toMatch(/^swr_/);

    const report = await getSharedReport(link.token);
    expect(report).toMatchObject({
      brandName: "Snitch",
      branding: { name: "Growth Agency Ltd", color: "#1a73e8", logoUrl: "https://agency.example/logo.png" },
      totalAnswers: 0,
      results: null,
    });
    expect((await listReportLinks(org.ctx, brandId))[0]!.lastViewedAt).not.toBeNull();
    // Only the hash is stored.
    expect(JSON.stringify(await getOwnerDb().reportLink.findMany())).not.toContain(link.token);

    await revokeReportLink(org.ctx, link.id);
    expect(await getSharedReport(link.token)).toBeNull();
    expect(await getSharedReport("swr_" + "x".repeat(43))).toBeNull();
    expect(await getSharedReport("not-a-token")).toBeNull();
  });

  it("adds results only when asked and allowed, and stops when the link expires or its creator leaves", async () => {
    const withRevenue = await createReportLink(org.ctx, brandId, { name: "Board", includeRevenue: true });
    expect((await getSharedReport(withRevenue.token))!.results).toMatchObject({ visits: 0, leads: 0, orders: 0 });

    const expiring = await createReportLink(org.ctx, brandId, { name: "Pitch", expiresInDays: 1 });
    expect(await getSharedReport(expiring.token, new Date(Date.now() + 2 * 86_400_000))).toBeNull();

    const a = await seedUser("Admin");
    await seedMembership(org.organizationId, a.id, "admin");
    const admin = await resolveTenantById(a.id, org.organizationId);
    const theirs = await createReportLink(admin, brandId, { name: "Client" });
    expect(await getSharedReport(theirs.token)).not.toBeNull();
    await getOwnerDb().membership.deleteMany({ where: { userId: a.id } });
    expect(await getSharedReport(theirs.token)).toBeNull();
  });

  it("is for admins, scoped to the organization, and the link context reads nothing else", async () => {
    const m = await seedUser("Member");
    await seedMembership(org.organizationId, m.id, "member");
    const member = await resolveTenantById(m.id, org.organizationId);
    await expect(createReportLink(member, brandId, { name: "Nope" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(updateReportBranding(org.ctx, { color: "red" })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(updateReportBranding(org.ctx, { logoUrl: "http://agency.example/l.png" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    const other = await createTenant("Other Agency");
    await expect(createReportLink(other.ctx, brandId, { name: "Steal" })).rejects.toMatchObject({ code: "NOT_FOUND" });

    const link = await createReportLink(org.ctx, brandId, { name: "Snitch team" });
    const seen = await withReportToken(hash(link.token), async (tx) => ({
      links: await tx.reportLink.count(),
      brands: await tx.brand.count(),
      orgs: await tx.organization.count(),
    }));
    expect(seen).toEqual({ links: 1, brands: 0, orgs: 0 });
  });
});
