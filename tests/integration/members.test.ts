import { changeMemberRole, listMembers, removeMember } from "@acknowleg/domain/members";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

let org: TenantFixture;

beforeEach(async () => {
  await resetDatabase();
  org = await createTenant("Alpha");
});

async function addMember(role: TenantContext["role"]) {
  const user = await seedUser(`${role} user`);
  const membership = await seedMembership(org.organizationId, user.id, role);
  const ctx = await resolveTenantById(user.id, org.organizationId);
  return { membership, ctx };
}

async function ownerMembershipId() {
  const owner = await getOwnerDb().membership.findFirstOrThrow({
    where: { organizationId: org.organizationId, userId: org.userId },
  });
  return owner.id;
}

describe("listMembers", () => {
  it("lists members with user details", async () => {
    await addMember("viewer");
    const members = await listMembers(org.ctx);
    expect(members).toHaveLength(2);
    expect(members[0]?.user.email).toMatch(/@example\.test$/);
  });
});

describe("changeMemberRole", () => {
  it("lets an owner promote a member", async () => {
    const { membership } = await addMember("member");
    const updated = await changeMemberRole(org.ctx, { membershipId: membership.id, role: "admin" });
    expect(updated.role).toBe("admin");
  });

  it("prevents admins from granting or revoking owner", async () => {
    const admin = await addMember("admin");
    const { membership } = await addMember("member");
    await expect(changeMemberRole(admin.ctx, { membershipId: membership.id, role: "owner" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      changeMemberRole(admin.ctx, { membershipId: await ownerMembershipId(), role: "viewer" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("prevents members and viewers from managing roles", async () => {
    const member = await addMember("member");
    const { membership } = await addMember("viewer");
    await expect(changeMemberRole(member.ctx, { membershipId: membership.id, role: "admin" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("prevents changing your own role", async () => {
    await expect(
      changeMemberRole(org.ctx, { membershipId: await ownerMembershipId(), role: "admin" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("allows demoting an owner only while another owner remains", async () => {
    const second = await addMember("owner");
    const demoted = await changeMemberRole(second.ctx, { membershipId: await ownerMembershipId(), role: "admin" });
    expect(demoted.role).toBe("admin");
  });
});

describe("removeMember", () => {
  it("keeps the last owner from leaving", async () => {
    await expect(removeMember(org.ctx, await ownerMembershipId())).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("lets any member leave and admins remove non-owners", async () => {
    const viewer = await addMember("viewer");
    await removeMember(viewer.ctx, viewer.membership.id);

    const admin = await addMember("admin");
    const { membership } = await addMember("member");
    await removeMember(admin.ctx, membership.id);
    expect(await listMembers(org.ctx)).toHaveLength(2);
  });

  it("does not let a removed member act on the organization", async () => {
    const viewer = await addMember("viewer");
    await removeMember(org.ctx, viewer.membership.id);
    await expect(resolveTenantById(viewer.ctx.userId, org.organizationId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("returns not found for a membership in another organization", async () => {
    const other = await createTenant("Beta");
    const foreign = await getOwnerDb().membership.findFirstOrThrow({ where: { organizationId: other.organizationId } });
    await expect(removeMember(org.ctx, foreign.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
