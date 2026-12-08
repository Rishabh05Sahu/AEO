import { seedOrganization, seedUser } from "@acknowleg/db/testing";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";

export interface TenantFixture {
  ctx: TenantContext;
  userId: string;
  organizationId: string;
}

/** Creates a user who owns a fresh organization, and resolves their real tenant context. */
export async function createTenant(name: string): Promise<TenantFixture> {
  const user = await seedUser(`${name} Owner`);
  const organization = await seedOrganization(user.id, name);
  const ctx = await resolveTenantById(user.id, organization.id);
  return { ctx, userId: user.id, organizationId: organization.id };
}
