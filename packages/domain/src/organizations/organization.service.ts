import { conflict, validationFailed } from "@acknowleg/core";
import { getDb, isUniqueViolation, withTenant, withUser } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";
import {
  createOrganizationSchema,
  organizationSlugSchema,
  slugify,
  updateOrganizationSchema,
} from "./organization.schema";
import { findMembershipsForUser, insertOrganizationWithOwner, updateOrganizationName } from "./organization.repository";

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  role: TenantContext["role"];
}

/** Creates an organization and makes the creating user its owner, atomically. */
export async function createOrganization(userId: string, input: unknown) {
  const data = parseInput(createOrganizationSchema, input);
  const slug = organizationSlugSchema.safeParse(data.slug ?? slugify(data.name));
  if (!slug.success) throw validationFailed("Choose a URL slug for this organization");

  const id = await generateId();
  try {
    return await withTenant(id, async (tx) => {
      const organization = await insertOrganizationWithOwner(tx, {
        id,
        name: data.name,
        slug: slug.data,
        ownerUserId: userId,
      });
      const ctx = toOwnerContext(organization, userId);
      await recordAudit(tx, ctx, { action: "organization.created", targetType: "organization", targetId: id });
      return organization;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("That URL slug is already taken");
    throw error;
  }
}

export async function listMyOrganizations(userId: string): Promise<OrganizationSummary[]> {
  const memberships = await withUser(userId, (tx) => findMembershipsForUser(tx, userId));
  return memberships.map(({ organization, role }) => ({ ...organization, role }));
}

export async function updateOrganization(ctx: TenantContext, input: unknown) {
  assertPermission(ctx, "org:update");
  const data = parseInput(updateOrganizationSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    const organization = await updateOrganizationName(tx, ctx.organizationId, data.name);
    await recordAudit(tx, ctx, {
      action: "organization.updated",
      targetType: "organization",
      targetId: ctx.organizationId,
      metadata: { name: data.name },
    });
    return organization;
  });
}

// The id must exist before insert because RLS checks it against the tenant context.
async function generateId(): Promise<string> {
  const rows = await getDb().$queryRaw<{ id: string }[]>`SELECT uuidv7()::text AS id`;
  const id = rows[0]?.id;
  if (!id) throw new Error("Failed to generate organization id");
  return id;
}

function toOwnerContext(organization: { id: string; slug: string; name: string }, userId: string) {
  return {
    organizationId: organization.id,
    organizationSlug: organization.slug,
    organizationName: organization.name,
    userId,
    role: "owner",
  } satisfies TenantContext;
}
