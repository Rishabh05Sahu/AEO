import type { Tx } from "@acknowleg/db";

export function findMembers(tx: Tx, organizationId: string) {
  return tx.membership.findMany({
    where: { organizationId },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: "asc" },
  });
}

export function findMembership(tx: Tx, organizationId: string, membershipId: string) {
  return tx.membership.findFirst({ where: { id: membershipId, organizationId } });
}

/** Locks the organization's owner rows so concurrent demotions cannot remove the last owner. */
export async function lockOwnerCount(tx: Tx, organizationId: string): Promise<number> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM memberships
    WHERE organization_id = ${organizationId}::uuid AND role = 'owner'
    FOR UPDATE`;
  return rows.length;
}
