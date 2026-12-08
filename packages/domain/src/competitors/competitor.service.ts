import { conflict, isUuid, notFound } from "@acknowleg/core";
import { isUniqueViolation, withTenant, type Competitor, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { getLimit } from "../usage";
import { createCompetitorSchema, updateCompetitorSchema } from "./competitor.schema";

const DUPLICATE_NAME = "A competitor with this name already exists for this brand";

export async function listCompetitors(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    return tx.competitor.findMany({ where: { organizationId: ctx.organizationId, brandId }, orderBy: { name: "asc" } });
  });
}

export async function createCompetitor(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "brand:write");
  const data = parseInput(createCompetitorSchema, input);
  return mapDuplicate(() =>
    withTenant(ctx.organizationId, async (tx) => {
      await requireBrand(tx, ctx, brandId);
      const [count, limit] = await Promise.all([
        tx.competitor.count({ where: { brandId } }),
        getLimit(tx, ctx.organizationId, "competitors.per_brand"),
      ]);
      if (count >= limit) throw conflict(`This brand already tracks the maximum of ${limit} competitors`);
      const competitor = await tx.competitor.create({ data: { ...data, organizationId: ctx.organizationId, brandId } });
      await recordAudit(tx, ctx, { action: "competitor.created", targetType: "competitor", targetId: competitor.id });
      return competitor;
    }),
  );
}

export async function updateCompetitor(ctx: TenantContext, competitorId: string, input: unknown) {
  assertPermission(ctx, "brand:write");
  const data = parseInput(updateCompetitorSchema, input);
  return mapDuplicate(() =>
    withTenant(ctx.organizationId, async (tx) => {
      await requireCompetitor(tx, ctx, competitorId);
      const competitor = await tx.competitor.update({ where: { id: competitorId }, data });
      await recordAudit(tx, ctx, { action: "competitor.updated", targetType: "competitor", targetId: competitorId });
      return competitor;
    }),
  );
}

export async function deleteCompetitor(ctx: TenantContext, competitorId: string) {
  assertPermission(ctx, "brand:write");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireCompetitor(tx, ctx, competitorId);
    if (await tx.brandMention.count({ where: { competitorId } })) {
      throw conflict("This competitor appears in recorded answers and cannot be deleted without losing history.");
    }
    await tx.competitor.delete({ where: { id: competitorId } });
    await recordAudit(tx, ctx, { action: "competitor.deleted", targetType: "competitor", targetId: competitorId });
  });
}

async function requireCompetitor(tx: Tx, ctx: TenantContext, competitorId: string): Promise<Competitor> {
  const competitor = isUuid(competitorId)
    ? await tx.competitor.findFirst({ where: { id: competitorId, organizationId: ctx.organizationId } })
    : null;
  if (!competitor) throw notFound("Competitor");
  return competitor;
}

async function mapDuplicate<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict(DUPLICATE_NAME);
    throw error;
  }
}
