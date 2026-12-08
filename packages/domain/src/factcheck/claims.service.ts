import { conflict, isUuid, notFound } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { claimInputSchema } from "./factcheck.schema";

/** Active claims per brand; each one is sent to the checker with every answer. */
export const MAX_ACTIVE_CLAIMS = 50;

const toData = (input: ReturnType<typeof claimInputSchema.parse>) => ({
  type: input.type,
  text: input.text,
  sourceUrl: input.sourceUrl ?? null,
  verifiedAt: input.verifiedAt ? new Date(`${input.verifiedAt}T00:00:00Z`) : null,
});

async function requireClaim(tx: Tx, brandId: string, claimId: string) {
  const claim = isUuid(claimId) ? await tx.brandClaim.findFirst({ where: { id: claimId, brandId } }) : null;
  if (!claim) throw notFound("Claim");
  return claim;
}

/** Adds a claim the brand stands behind (FCT-CE01..05). New answers are checked against it. */
export async function createClaim(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "brand:write");
  const data = toData(parseInput(claimInputSchema, input));
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    if ((await tx.brandClaim.count({ where: { brandId, isActive: true } })) >= MAX_ACTIVE_CLAIMS) {
      throw conflict(`This brand already has ${MAX_ACTIVE_CLAIMS} active claims; retire some first`);
    }
    const claim = await tx.brandClaim.create({
      data: { ...data, organizationId: ctx.organizationId, brandId, createdById: ctx.userId },
    });
    await recordAudit(tx, ctx, {
      action: "factcheck.claim_created",
      targetType: "brand_claim",
      targetId: claim.id,
      metadata: { type: claim.type },
    });
    return claim;
  });
}

/** Retires or re-activates a claim. Retired claims are not checked; their findings and issues stay. */
export async function setClaimActive(ctx: TenantContext, brandId: string, claimId: string, isActive: boolean) {
  assertPermission(ctx, "brand:write");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    await requireClaim(tx, brandId, claimId);
    const claim = await tx.brandClaim.update({ where: { id: claimId }, data: { isActive } });
    await recordAudit(tx, ctx, {
      action: isActive ? "factcheck.claim_activated" : "factcheck.claim_retired",
      targetType: "brand_claim",
      targetId: claimId,
    });
    return claim;
  });
}

/** Deletes a claim that no answer has been checked against yet (otherwise retire it). */
export async function deleteClaim(ctx: TenantContext, brandId: string, claimId: string) {
  assertPermission(ctx, "brand:write");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    await requireClaim(tx, brandId, claimId);
    if (await tx.claimFinding.count({ where: { claimId } }))
      throw conflict("Answers were checked against this claim; retire it instead");
    await tx.brandClaim.delete({ where: { id: claimId } });
    await recordAudit(tx, ctx, { action: "factcheck.claim_deleted", targetType: "brand_claim", targetId: claimId });
  });
}
