import { conflict, validationFailed } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import type { CmsHttp } from "../content/cms/cms-http";
import { cmsHttp } from "../content/cms/default-http";
import { requireConnection } from "./connection.service";
import { MetaError } from "./graph";
import { metaGraphFor } from "./token-store";

/** Pixel event the tracking script fires for AI-assistant visits (data-meta-retarget). */
export const AI_VISIT_EVENT = "AIAssistantVisit";
const RETENTION_SECONDS = 30 * 24 * 60 * 60;

/**
 * C2.6: Meta website custom audience rule: people whose browser fired AIAssistantVisit on the
 * brand's pixel in the last 30 days, minus those who fired Purchase in that time.
 */
export function aiVisitorRule(pixelId: string) {
  const rule = (event: string) => ({
    event_sources: [{ id: pixelId, type: "pixel" }],
    retention_seconds: RETENTION_SECONDS,
    filter: { operator: "and", filters: [{ field: "event", operator: "eq", value: event }] },
  });
  return {
    inclusions: { operator: "or", rules: [rule(AI_VISIT_EVENT)] },
    exclusions: { operator: "or", rules: [rule("Purchase")] },
  };
}

/**
 * Creates the audience once on the brand's first linked ad account (later calls return the
 * existing one). Needs the pixel id (set with the Conversions API settings) and ads management.
 * Meta fills it from the pixel's last 30 days; the site must load the tracking script with
 * data-meta-retarget for the event to exist.
 */
export async function createAiVisitorAudience(ctx: TenantContext, brandId: string, http: CmsHttp = cmsHttp()) {
  assertPermission(ctx, "revenue:manage");
  const connection = await requireConnection(ctx, brandId);
  if (connection.aiVisitorAudienceId) return { audienceId: connection.aiVisitorAudienceId, created: false };
  if (!connection.pixelId) throw validationFailed("Enter the pixel (dataset) id under Conversions API first");
  if (!connection.scopes.includes("ads_management"))
    throw validationFailed("Reconnect Meta and allow ads management to create audiences");
  const account = await withTenant(ctx.organizationId, (tx) =>
    tx.adAccount.findFirst({
      where: { brandId, platform: "meta", source: "api" },
      orderBy: { createdAt: "asc" },
      select: { externalId: true },
    }),
  );
  if (!account?.externalId) throw conflict("Link a Meta ad account first");
  const brand = await withTenant(ctx.organizationId, (tx) =>
    tx.brand.findUniqueOrThrow({ where: { id: brandId }, select: { name: true } }),
  );
  const graph = await metaGraphFor(ctx.organizationId, connection.id, http);
  let audienceId: string;
  try {
    const created = await graph.post(
      `/${account.externalId}/customaudiences`,
      {
        name: `AI-assistant visitors who did not buy (${brand.name})`.slice(0, 200),
        description: `People who arrived from an AI assistant (pixel event ${AI_VISIT_EVENT}) in the last 30 days, without a Purchase.`,
        rule: JSON.stringify(aiVisitorRule(connection.pixelId)),
        prefill: true,
      },
      z.object({ id: z.string() }),
    );
    audienceId = created.id;
  } catch (error) {
    if (error instanceof MetaError && !error.retryable)
      throw validationFailed(`Meta refused the audience: ${error.message}`);
    throw error;
  }
  await withTenant(ctx.organizationId, async (tx) => {
    await tx.adPlatformConnection.update({ where: { id: connection.id }, data: { aiVisitorAudienceId: audienceId } });
    await recordAudit(tx, ctx, {
      action: "ads.meta_ai_visitor_audience_created",
      targetType: "ad_platform_connection",
      targetId: connection.id,
      metadata: { audienceId },
    });
  });
  return { audienceId, created: true };
}
