import { notFound } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../../audit";
import { parseInput } from "../../shared/parse-input";
import { createCompetitor } from "../competitor.service";

const decisionSchema = z.object({ key: z.string().min(1).max(120), name: z.string().trim().min(1).max(80) });

async function requireFound(ctx: TenantContext, brandId: string, key: string) {
  const found = await withTenant(ctx.organizationId, (tx) => tx.answerEntity.findFirst({ where: { brandId, key } }));
  if (!found) throw notFound("Suggested competitor");
}

/** Starts tracking a discovered company as a competitor (same limits as adding one by hand). */
export async function trackSuggestedCompetitor(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "brand:write");
  const { key, name } = parseInput(decisionSchema, input);
  await requireFound(ctx, brandId, key);
  const competitor = await createCompetitor(ctx, brandId, { name });
  await withTenant(ctx.organizationId, (tx) =>
    tx.competitorSuggestion.upsert({
      where: { brandId_key: { brandId, key } },
      create: {
        organizationId: ctx.organizationId,
        brandId,
        key,
        name,
        decision: "tracked",
        competitorId: competitor.id,
        decidedById: ctx.userId,
      },
      update: { decision: "tracked", competitorId: competitor.id, decidedById: ctx.userId, decidedAt: new Date() },
    }),
  );
  return competitor;
}

/** Hides a discovered company for good. */
export async function dismissSuggestedCompetitor(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "brand:write");
  const { key, name } = parseInput(decisionSchema, input);
  await requireFound(ctx, brandId, key);
  await withTenant(ctx.organizationId, async (tx) => {
    await tx.competitorSuggestion.upsert({
      where: { brandId_key: { brandId, key } },
      create: {
        organizationId: ctx.organizationId,
        brandId,
        key,
        name,
        decision: "dismissed",
        decidedById: ctx.userId,
      },
      update: { decision: "dismissed", decidedById: ctx.userId, decidedAt: new Date() },
    });
    await recordAudit(tx, ctx, {
      action: "competitor.suggestion_dismissed",
      targetType: "brand",
      targetId: brandId,
      metadata: { name },
    });
  });
}
