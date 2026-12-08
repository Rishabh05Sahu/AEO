import { withInviteToken } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import {
  acceptInvitation,
  createInvitation,
  listPendingInvitations,
  previewInvitation,
  revokeInvitation,
} from "@acknowleg/domain/invitations";
import { resolveTenantById } from "@acknowleg/tenancy";
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

let org: TenantFixture;

beforeEach(async () => {
  await resetDatabase();
  org = await createTenant("Alpha");
});

async function invitee(email = `invitee-${Date.now()}@example.test`) {
  const user = await getOwnerDb().user.create({ data: { name: "Invitee", email } });
  return { id: user.id, email };
}

describe("creating invitations", () => {
  it("stores only a token hash and lists the pending invitation", async () => {
    const { invitation, token } = await createInvitation(org.ctx, {
      email: " New.Person@Example.test ",
      role: "member",
    });
    expect(invitation.email).toBe("new.person@example.test");
    expect(invitation.tokenHash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(JSON.stringify(await getOwnerDb().invitation.findMany())).not.toContain(token);
    expect(await listPendingInvitations(org.ctx)).toHaveLength(1);
  });

  it("re-inviting the same email invalidates the previous link", async () => {
    const first = await createInvitation(org.ctx, { email: "x@example.test", role: "member" });
    await createInvitation(org.ctx, { email: "x@example.test", role: "viewer" });
    expect((await previewInvitation(first.token)).status).toBe("revoked");
    expect(await listPendingInvitations(org.ctx)).toHaveLength(1);
  });

  it("enforces permissions and the owner rule, and rejects existing members", async () => {
    const memberUser = await seedUser("Member");
    await seedMembership(org.organizationId, memberUser.id, "member");
    const member = await resolveTenantById(memberUser.id, org.organizationId);
    await expect(createInvitation(member, { email: "a@example.test", role: "viewer" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      createInvitation({ ...org.ctx, role: "admin" }, { email: "a@example.test", role: "owner" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      createInvitation(org.ctx, { email: memberUser.email.toUpperCase(), role: "admin" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(createInvitation(org.ctx, { email: "not-an-email", role: "member" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });
});

describe("accepting invitations", () => {
  it("adds the matching user with the invited role, exactly once", async () => {
    const person = await invitee();
    const { token } = await createInvitation(org.ctx, { email: person.email, role: "viewer" });
    expect(await previewInvitation(token)).toMatchObject({
      organizationName: "Alpha",
      role: "viewer",
      status: "pending",
    });

    expect(await acceptInvitation(person, token)).toEqual({ organizationSlug: org.ctx.organizationSlug });
    const ctx = await resolveTenantById(person.id, org.organizationId);
    expect(ctx.role).toBe("viewer");
    await expect(acceptInvitation(person, token)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("refuses a different email, revoked and expired invitations", async () => {
    const person = await invitee();
    const other = await invitee(`other-${Date.now()}@example.test`);
    const { token, invitation } = await createInvitation(org.ctx, { email: person.email, role: "member" });
    await expect(acceptInvitation(other, token)).rejects.toMatchObject({ code: "FORBIDDEN" });

    await revokeInvitation(org.ctx, invitation.id);
    await expect(acceptInvitation(person, token)).rejects.toMatchObject({ code: "CONFLICT" });

    const fresh = await createInvitation(org.ctx, { email: person.email, role: "member" });
    await getOwnerDb().invitation.update({
      where: { id: fresh.invitation.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expect(acceptInvitation(person, fresh.token)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("treats malformed and unknown tokens as not found", async () => {
    await expect(previewInvitation("short")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(previewInvitation("A".repeat(43))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("invite-token context", () => {
  it("reveals only the invitation matching the token, and no other tenant data", async () => {
    const other = await createTenant("Beta");
    await createInvitation(other.ctx, { email: "beta@example.test", role: "member" });
    const { token } = await createInvitation(org.ctx, { email: "alpha@example.test", role: "member" });
    const hash = createHash("sha256").update(token).digest("hex");

    const visible = await withInviteToken(hash, async (tx) => ({
      invitations: await tx.invitation.findMany({ select: { email: true } }),
      memberships: await tx.membership.count(),
      organizations: await tx.organization.count(),
    }));
    expect(visible).toEqual({ invitations: [{ email: "alpha@example.test" }], memberships: 0, organizations: 0 });

    const tampered = await withInviteToken(hash, (tx) => tx.invitation.updateMany({ data: { role: "owner" } }));
    expect(tampered.count).toBe(0);
  });
});
