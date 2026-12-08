import { conflict, forbidden, notFound } from "@acknowleg/core";
import { withTenant, type Membership, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";
import { changeMemberRoleSchema } from "./member.schema";
import { findMembers, findMembership, lockOwnerCount } from "./member.repository";

export async function listMembers(ctx: TenantContext) {
  assertPermission(ctx, "member:read");
  return withTenant(ctx.organizationId, (tx) => findMembers(tx, ctx.organizationId));
}

export async function changeMemberRole(ctx: TenantContext, input: unknown) {
  assertPermission(ctx, "member:manage");
  const { membershipId, role } = parseInput(changeMemberRoleSchema, input);

  return withTenant(ctx.organizationId, async (tx) => {
    const target = await requireMembership(tx, ctx, membershipId);
    if (target.userId === ctx.userId) throw forbidden("You cannot change your own role");
    if ((target.role === "owner" || role === "owner") && ctx.role !== "owner") {
      throw forbidden("Only owners can grant or revoke the owner role");
    }
    if (target.role === "owner" && role !== "owner") await assertNotLastOwner(tx, ctx);

    const updated = await tx.membership.update({ where: { id: target.id }, data: { role } });
    await recordAudit(tx, ctx, {
      action: "member.role_changed",
      targetType: "membership",
      targetId: target.id,
      metadata: { from: target.role, to: role },
    });
    return updated;
  });
}

/** Removes a member. Members may always remove themselves (leave), unless they are the last owner. */
export async function removeMember(ctx: TenantContext, membershipId: string) {
  return withTenant(ctx.organizationId, async (tx) => {
    const target = await requireMembership(tx, ctx, membershipId);
    const isSelf = target.userId === ctx.userId;
    if (!isSelf) assertPermission(ctx, "member:manage");
    if (target.role === "owner" && !isSelf && ctx.role !== "owner") {
      throw forbidden("Only owners can remove an owner");
    }
    if (target.role === "owner") await assertNotLastOwner(tx, ctx);

    await tx.membership.delete({ where: { id: target.id } });
    await recordAudit(tx, ctx, {
      action: isSelf ? "member.left" : "member.removed",
      targetType: "membership",
      targetId: target.id,
      metadata: { userId: target.userId },
    });
  });
}

async function requireMembership(tx: Tx, ctx: TenantContext, membershipId: string): Promise<Membership> {
  const membership = await findMembership(tx, ctx.organizationId, membershipId);
  if (!membership) throw notFound("Member");
  return membership;
}

async function assertNotLastOwner(tx: Tx, ctx: TenantContext): Promise<void> {
  const owners = await lockOwnerCount(tx, ctx.organizationId);
  if (owners <= 1) throw conflict("An organization must keep at least one owner");
}
