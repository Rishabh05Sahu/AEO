import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { deleteOrganization, exportOrganizationData } from "@acknowleg/domain/organizations";
import { resolveTenantById } from "@acknowleg/tenancy";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

let org: TenantFixture;
let other: TenantFixture;

async function seed(fixture: TenantFixture, label: string) {
  const db = getOwnerDb();
  await db.brand.create({
    data: { organizationId: fixture.organizationId, name: `${label} Brand`, domain: `${label}.test` },
  });
  await db.webhookEndpoint.create({
    data: {
      organizationId: fixture.organizationId,
      url: `https://${label}.test/hook`,
      events: ["run.completed"],
      secret: `whsec_SECRET_${label}`,
    },
  });
}

beforeEach(async () => {
  await resetDatabase();
  org = await createTenant("Lifecycle Org");
  other = await createTenant("Other Org");
  await seed(org, "mine");
  await seed(other, "theirs");
});

describe("organization export and deletion (Phase 15)", () => {
  it("exports this organization's data only, without secrets", async () => {
    const parsed = JSON.parse(await exportOrganizationData(org.ctx)) as {
      organization: { id: string };
      tables: Record<string, Record<string, unknown>[]>;
    };
    expect(parsed.organization.id).toBe(org.organizationId);
    expect(parsed.tables.brands?.map((b) => b.name)).toEqual(["mine Brand"]);
    expect(parsed.tables.webhook_endpoints?.[0]).toMatchObject({ url: "https://mine.test/hook" });
    expect(parsed.tables.webhook_endpoints?.[0]).not.toHaveProperty("secret");
    expect(parsed.tables.memberships).toHaveLength(1);
    const text = JSON.stringify(parsed);
    expect(text).not.toContain("whsec_SECRET");
    expect(text).not.toContain("theirs");
    expect(text).not.toContain(other.organizationId);
  });

  it("lets only owners export or delete, and requires the exact name", async () => {
    const admin = await seedUser("Admin");
    await seedMembership(org.organizationId, admin.id, "admin");
    const adminCtx = await resolveTenantById(admin.id, org.organizationId);
    await expect(exportOrganizationData(adminCtx)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(deleteOrganization(adminCtx, "Lifecycle Org")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(deleteOrganization(org.ctx, "lifecycle org")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await getOwnerDb().organization.count({ where: { id: org.organizationId } })).toBe(1);
  });

  it("blocks deletion while a paid plan is active", async () => {
    await getOwnerDb().billingAccount.create({
      data: {
        organizationId: org.organizationId,
        customerId: "ctm_1",
        subscriptionId: "sub_1",
        plan: "starter",
        status: "active",
      },
    });
    await expect(deleteOrganization(org.ctx, "Lifecycle Org")).rejects.toMatchObject({ code: "CONFLICT" });
    await getOwnerDb().billingAccount.updateMany({ data: { status: "canceled", plan: "free" } });
    await deleteOrganization(org.ctx, "Lifecycle Org");
    expect(await getOwnerDb().organization.count({ where: { id: org.organizationId } })).toBe(0);
  });

  it("deletes everything that belongs to the organization and nothing else", async () => {
    await deleteOrganization(org.ctx, " Lifecycle Org ");
    const db = getOwnerDb();
    expect(await db.organization.count({ where: { id: org.organizationId } })).toBe(0);
    expect(await db.brand.count({ where: { organizationId: org.organizationId } })).toBe(0);
    expect(await db.webhookEndpoint.count({ where: { organizationId: org.organizationId } })).toBe(0);
    expect(await db.membership.count({ where: { organizationId: org.organizationId } })).toBe(0);
    expect(await db.brand.count({ where: { organizationId: other.organizationId } })).toBe(1);
    expect(await db.user.count({ where: { id: org.userId } })).toBe(1);
  });
});
