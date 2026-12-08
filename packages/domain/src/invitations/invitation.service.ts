import { conflict, forbidden, isUuid, notFound } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";
import {
  createInvitationSchema,
  INVITATION_TTL_MS,
  invitationStatus,
  MAX_PENDING_INVITATIONS,
} from "./invitation.schema";
import { generateInviteToken } from "./invitation-token";

const pendingWhere = (organizationId: string) => ({
  organizationId,
  acceptedAt: null,
  revokedAt: null,
  expiresAt: { gt: new Date() },
});

/**
 * Creates an invitation and returns the one-time link token. Re-inviting the same email
 * revokes the previous pending invitation, so only the newest link works.
 */
export async function createInvitation(ctx: TenantContext, input: unknown) {
  assertPermission(ctx, "member:manage");
  const { email, role } = parseInput(createInvitationSchema, input);
  if (role === "owner" && ctx.role !== "owner") throw forbidden("Only owners can invite owners");

  const { token, tokenHash } = generateInviteToken();
  const invitation = await withTenant(ctx.organizationId, async (tx) => {
    const existingMember = await tx.membership.findFirst({
      where: { organizationId: ctx.organizationId, user: { email: { equals: email, mode: "insensitive" } } },
    });
    if (existingMember) throw conflict("This person is already a member");

    await tx.invitation.updateMany({
      where: { ...pendingWhere(ctx.organizationId), email },
      data: { revokedAt: new Date() },
    });
    if ((await tx.invitation.count({ where: pendingWhere(ctx.organizationId) })) >= MAX_PENDING_INVITATIONS) {
      throw conflict(`An organization can have at most ${MAX_PENDING_INVITATIONS} pending invitations`);
    }
    const created = await tx.invitation.create({
      data: {
        organizationId: ctx.organizationId,
        email,
        role,
        tokenHash,
        invitedById: ctx.userId,
        expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
      },
    });
    await recordAudit(tx, ctx, {
      action: "invitation.created",
      targetType: "invitation",
      targetId: created.id,
      metadata: { email, role },
    });
    return created;
  });
  return { invitation, token };
}

export async function listPendingInvitations(ctx: TenantContext) {
  assertPermission(ctx, "member:read");
  return withTenant(ctx.organizationId, (tx) =>
    tx.invitation.findMany({
      where: pendingWhere(ctx.organizationId),
      select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
  );
}

export async function revokeInvitation(ctx: TenantContext, invitationId: string) {
  assertPermission(ctx, "member:manage");
  await withTenant(ctx.organizationId, async (tx) => {
    const invitation = isUuid(invitationId)
      ? await tx.invitation.findFirst({ where: { id: invitationId, organizationId: ctx.organizationId } })
      : null;
    if (!invitation) throw notFound("Invitation");
    if (invitationStatus(invitation) !== "pending") throw conflict("This invitation is no longer pending");
    if (invitation.role === "owner" && ctx.role !== "owner") {
      throw forbidden("Only owners can revoke owner invitations");
    }
    await tx.invitation.update({ where: { id: invitation.id }, data: { revokedAt: new Date() } });
    await recordAudit(tx, ctx, { action: "invitation.revoked", targetType: "invitation", targetId: invitation.id });
  });
}
