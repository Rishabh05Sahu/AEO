import { isUuid, notFound, validationFailed } from "@statwide/core";
import { withTenant, type Tx } from "@statwide/db";
import { assertPermission, roleHasPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";

export const MAX_ROUTING_MEMBERS = 50;

/** Members who may own leads: they must be able to see them (revenue:read). */
async function leadOwners(tx: Tx, organizationId: string) {
  const members = await tx.membership.findMany({
    where: { organizationId },
    orderBy: { createdAt: "asc" },
    select: { role: true, user: { select: { id: true, name: true, email: true } } },
  });
  return members.filter((m) => roleHasPermission(m.role, "revenue:read")).map((m) => m.user);
}

/**
 * C2.4: the next owner for a new lead, round-robin over the site's chosen members in their saved
 * order. Members who left or lost revenue access are skipped. The cursor is incremented in the
 * same transaction (row lock), so concurrent leads never get the same turn.
 */
export async function nextLeadOwner(
  tx: Tx,
  site: { id: string; organizationId: string; routingEnabled: boolean; routingUserIds: string[] },
): Promise<string | null> {
  if (!site.routingEnabled || site.routingUserIds.length === 0) return null;
  const allowed = new Set((await leadOwners(tx, site.organizationId)).map((u) => u.id));
  const eligible = site.routingUserIds.filter((id) => allowed.has(id));
  if (eligible.length === 0) return null;
  const { routingCursor } = await tx.trackingSite.update({
    where: { id: site.id },
    data: { routingCursor: { increment: 1 } },
    select: { routingCursor: true },
  });
  return eligible[(routingCursor - 1) % eligible.length]!;
}

export const leadRoutingSchema = z.object({
  enabled: z.boolean(),
  userIds: z.array(z.uuid()).max(MAX_ROUTING_MEMBERS).default([]),
});

export async function updateLeadRouting(ctx: TenantContext, brandId: string, raw: unknown): Promise<void> {
  assertPermission(ctx, "revenue:manage");
  const input = parseInput(leadRoutingSchema, raw);
  if (!isUuid(brandId)) throw notFound("Brand");
  const userIds = [...new Set(input.userIds)];
  if (input.enabled && userIds.length === 0) throw validationFailed("Choose at least one person to route leads to");
  await withTenant(ctx.organizationId, async (tx) => {
    const site = await tx.trackingSite.findFirst({
      where: { organizationId: ctx.organizationId, brandId },
      select: { id: true },
    });
    if (!site) throw notFound("Tracking site");
    const allowed = new Set((await leadOwners(tx, ctx.organizationId)).map((u) => u.id));
    if (userIds.some((id) => !allowed.has(id))) throw validationFailed("Leads can only go to members who can see them");
    await tx.trackingSite.update({
      where: { id: site.id },
      data: { routingEnabled: input.enabled, routingUserIds: userIds },
    });
    await recordAudit(tx, ctx, {
      action: "revenue.lead_routing",
      targetType: "tracking_site",
      targetId: site.id,
      metadata: { enabled: input.enabled, members: userIds.length },
    });
  });
}

/** Routing settings plus the members who can own leads (for the settings form and owner menus). */
export async function getLeadRouting(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "revenue:read");
  if (!isUuid(brandId)) throw notFound("Brand");
  return withTenant(ctx.organizationId, async (tx) => {
    const site = await tx.trackingSite.findFirst({
      where: { organizationId: ctx.organizationId, brandId },
      select: { routingEnabled: true, routingUserIds: true },
    });
    return { site, owners: await leadOwners(tx, ctx.organizationId) };
  });
}

/** Hands a lead to a member who can see leads, or back to nobody (null). */
export async function assignLead(ctx: TenantContext, leadId: string, rawUserId: unknown): Promise<void> {
  assertPermission(ctx, "lead:manage");
  const userId = parseInput(z.union([z.uuid(), z.literal("")]), rawUserId) || null;
  if (!isUuid(leadId)) throw notFound("Lead");
  await withTenant(ctx.organizationId, async (tx) => {
    const lead = await tx.lead.findFirst({
      where: { id: leadId, organizationId: ctx.organizationId },
      select: { id: true, assignedUserId: true },
    });
    if (!lead) throw notFound("Lead");
    if (userId && !(await leadOwners(tx, ctx.organizationId)).some((u) => u.id === userId)) {
      throw validationFailed("Leads can only go to members who can see them");
    }
    if (lead.assignedUserId === userId) return;
    await tx.lead.update({ where: { id: lead.id }, data: { assignedUserId: userId } });
    await recordAudit(tx, ctx, {
      action: "lead.assigned",
      targetType: "lead",
      targetId: lead.id,
      metadata: { from: lead.assignedUserId, to: userId },
    });
  });
}
