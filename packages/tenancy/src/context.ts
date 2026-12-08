import { forbidden, isUuid, notFound } from "@acknowleg/core";
import { withUser, type MembershipRole } from "@acknowleg/db";
import { roleHasPermission, type Permission } from "./permissions";

/**
 * Server-resolved authorization context. It is only ever constructed from a verified
 * session user plus a membership row read from the database; never from client input.
 */
export interface TenantContext {
  readonly organizationId: string;
  readonly organizationSlug: string;
  readonly organizationName: string;
  readonly userId: string;
  readonly role: MembershipRole;
  /**
   * Set when the request is authenticated with an API key: the key acts as its creator, limited to
   * these scopes. Every permission check (can/assertPermission) applies both, so API keys and MCP
   * use exactly the authorization of the domain services.
   */
  readonly scopes?: ReadonlySet<Permission>;
}

export async function resolveTenantBySlug(userId: string, slug: string): Promise<TenantContext> {
  return resolveTenant(userId, { slug });
}

export async function resolveTenantById(userId: string, organizationId: string): Promise<TenantContext> {
  // Identifiers come from URLs; a malformed one is simply an organization the user cannot see.
  if (!isUuid(organizationId)) throw notFound("Organization");
  return resolveTenant(userId, { id: organizationId });
}

async function resolveTenant(userId: string, where: { slug: string } | { id: string }) {
  const membership = await withUser(userId, (tx) =>
    tx.membership.findFirst({
      where: { userId, organization: where },
      include: { organization: true },
    }),
  );
  // Non-members get NOT_FOUND so that organization existence is not disclosed.
  if (!membership) throw notFound("Organization");
  return {
    organizationId: membership.organizationId,
    organizationSlug: membership.organization.slug,
    organizationName: membership.organization.name,
    userId,
    role: membership.role,
  };
}

export function can(ctx: TenantContext, permission: Permission): boolean {
  return roleHasPermission(ctx.role, permission) && (ctx.scopes === undefined || ctx.scopes.has(permission));
}

export function assertPermission(ctx: TenantContext, permission: Permission): void {
  if (!can(ctx, permission)) throw forbidden();
}
