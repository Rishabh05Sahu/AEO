import { createOrganization, listMyOrganizations, updateOrganization } from "@acknowleg/domain/organizations";
import { getOwnerDb, resetDatabase, seedUser } from "@acknowleg/db/testing";
import { resolveTenantBySlug } from "@acknowleg/tenancy";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant } from "../setup/fixtures";

beforeEach(resetDatabase);

describe("createOrganization", () => {
  it("creates the organization, an owner membership and an audit record atomically", async () => {
    const user = await seedUser();
    const org = await createOrganization(user.id, { name: "Acme Analytics" });

    expect(org.slug).toBe("acme-analytics");
    const owner = getOwnerDb();
    const membership = await owner.membership.findFirstOrThrow({ where: { organizationId: org.id } });
    expect(membership).toMatchObject({ userId: user.id, role: "owner" });
    const audit = await owner.auditLog.findFirstOrThrow({ where: { organizationId: org.id } });
    expect(audit.action).toBe("organization.created");
  });

  it("reports a taken slug as a conflict", async () => {
    const user = await seedUser();
    await createOrganization(user.id, { name: "Acme", slug: "acme" });
    await expect(createOrganization(user.id, { name: "Other", slug: "acme" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("validates input", async () => {
    const user = await seedUser();
    await expect(createOrganization(user.id, { name: "x" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });
});

describe("listMyOrganizations", () => {
  it("lists only organizations the user belongs to", async () => {
    const a = await createTenant("Alpha");
    await createTenant("Beta");
    const orgs = await listMyOrganizations(a.userId);
    expect(orgs).toEqual([expect.objectContaining({ id: a.organizationId, role: "owner" })]);
  });
});

describe("resolveTenantBySlug", () => {
  it("hides organizations the user is not a member of", async () => {
    const a = await createTenant("Alpha");
    const b = await createTenant("Beta");
    await expect(resolveTenantBySlug(a.userId, b.ctx.organizationSlug)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(resolveTenantBySlug(a.userId, "does-not-exist")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("updateOrganization", () => {
  it("requires org:update", async () => {
    const a = await createTenant("Alpha");
    await expect(updateOrganization({ ...a.ctx, role: "member" }, { name: "Renamed" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const updated = await updateOrganization(a.ctx, { name: "Renamed" });
    expect(updated.name).toBe("Renamed");
  });
});
