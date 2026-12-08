import type { Tx } from "@acknowleg/db";

export function insertOrganizationWithOwner(
  tx: Tx,
  data: { id: string; name: string; slug: string; ownerUserId: string },
) {
  return tx.organization.create({
    data: {
      id: data.id,
      name: data.name,
      slug: data.slug,
      memberships: { create: { userId: data.ownerUserId, role: "owner" } },
    },
  });
}

export function findMembershipsForUser(tx: Tx, userId: string) {
  return tx.membership.findMany({
    where: { userId },
    include: { organization: { select: { id: true, name: true, slug: true } } },
    orderBy: { organization: { name: "asc" } },
  });
}

export function updateOrganizationName(tx: Tx, organizationId: string, name: string) {
  return tx.organization.update({ where: { id: organizationId }, data: { name } });
}
