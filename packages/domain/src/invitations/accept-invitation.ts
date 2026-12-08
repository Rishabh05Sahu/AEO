import { conflict, forbidden, notFound } from "@acknowleg/core";
import { withInviteToken, withTenant, type Invitation } from "@acknowleg/db";
import { invitationStatus, type InvitationStatus } from "./invitation.schema";
import { hashInviteToken, isWellFormedInviteToken } from "./invitation-token";

export interface InvitationPreview {
  organizationName: string;
  email: string;
  role: Invitation["role"];
  status: InvitationStatus;
}

/** Reads only the invitation matching the link token (RLS invite-token context). */
async function findByToken(token: string): Promise<Invitation> {
  if (!isWellFormedInviteToken(token)) throw notFound("Invitation");
  const tokenHash = hashInviteToken(token);
  const invitation = await withInviteToken(tokenHash, (tx) => tx.invitation.findUnique({ where: { tokenHash } }));
  if (!invitation) throw notFound("Invitation");
  return invitation;
}

/** What the invite page shows before accepting. Possession of the link is the authorization. */
export async function previewInvitation(token: string): Promise<InvitationPreview> {
  const invitation = await findByToken(token);
  const organization = await withTenant(invitation.organizationId, (tx) =>
    tx.organization.findUniqueOrThrow({ where: { id: invitation.organizationId }, select: { name: true } }),
  );
  return {
    organizationName: organization.name,
    email: invitation.email,
    role: invitation.role,
    status: invitationStatus(invitation),
  };
}

/**
 * Accepts an invitation for the signed-in user. The user's email must match the invitation.
 * The conditional update makes the link single-use even under concurrent requests.
 */
export async function acceptInvitation(user: { id: string; email: string }, token: string) {
  const invitation = await findByToken(token);
  const status = invitationStatus(invitation);
  if (status !== "pending") throw conflict(`This invitation is ${status}`);
  if (invitation.email !== user.email.trim().toLowerCase()) {
    throw forbidden(`This invitation was sent to ${invitation.email}. Sign in with that email to accept it.`);
  }

  return withTenant(invitation.organizationId, async (tx) => {
    const existing = await tx.membership.findFirst({
      where: { organizationId: invitation.organizationId, userId: user.id },
    });
    if (existing) throw conflict("You are already a member of this organization");

    const claimed = await tx.invitation.updateMany({
      where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { acceptedAt: new Date(), acceptedById: user.id },
    });
    if (claimed.count === 0) throw conflict("This invitation is no longer valid");

    await tx.membership.create({
      data: { organizationId: invitation.organizationId, userId: user.id, role: invitation.role },
    });
    await tx.auditLog.create({
      data: {
        organizationId: invitation.organizationId,
        actorUserId: user.id,
        action: "invitation.accepted",
        targetType: "invitation",
        targetId: invitation.id,
        metadata: { role: invitation.role },
      },
    });
    const organization = await tx.organization.findUniqueOrThrow({
      where: { id: invitation.organizationId },
      select: { slug: true },
    });
    return { organizationSlug: organization.slug };
  });
}
