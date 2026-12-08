import { conflict, notFound } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { newPublicKey, newSalt } from "./identity";
import { siteInputSchema } from "./revenue.schema";

export async function requireSite(tx: Tx, brandId: string) {
  const site = await tx.trackingSite.findFirst({ where: { brandId } });
  if (!site) throw notFound("Tracking site");
  return site;
}

/** REV-01: turns on first-party tracking for a brand and returns its public key. */
export async function createTrackingSite(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "revenue:manage");
  const data = parseInput(siteInputSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    if (await tx.trackingSite.findFirst({ where: { brandId } })) throw conflict("Tracking is already set up");
    const site = await tx.trackingSite.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        publicKey: newPublicKey(),
        identitySalt: newSalt(),
        allowedHosts: data.allowedHosts,
        lookbackDays: data.lookbackDays,
        createdById: ctx.userId,
      },
      select: { id: true, publicKey: true },
    });
    await recordAudit(tx, ctx, {
      action: "revenue.tracking_created",
      targetType: "tracking_site",
      targetId: site.id,
      metadata: { hosts: data.allowedHosts },
    });
    return site;
  });
}

/** Changes the allowed hosts or the lookback window (facts are recomputed by the caller). */
export async function updateTrackingSite(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "revenue:manage");
  const data = parseInput(siteInputSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const site = await requireSite(tx, brandId);
    await tx.trackingSite.update({ where: { id: site.id }, data });
    await recordAudit(tx, ctx, {
      action: "revenue.tracking_updated",
      targetType: "tracking_site",
      targetId: site.id,
      metadata: { hosts: data.allowedHosts, lookbackDays: data.lookbackDays },
    });
  });
}
