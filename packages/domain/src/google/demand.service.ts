import { isUuid, notFound } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { requireBrand } from "../brands/brand.service";
import { buildSearchDemand } from "./demand";
import { googleAvailable } from "./connection.service";

/** The brand's Google connection state and search demand per tracked prompt (A6). */
export async function getSearchDemand(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  if (!isUuid(brandId)) throw notFound("Brand");
  return withTenant(ctx.organizationId, async (tx) => {
    const brand = await requireBrand(tx, ctx, brandId);
    const connection = await tx.googleConnection.findUnique({
      where: { brandId },
      select: {
        searchConsoleSite: true,
        availableSites: true,
        status: true,
        statusMessage: true,
        lastSyncedAt: true,
        secret: true,
      },
    });
    const [prompts, queries, period] = await Promise.all([
      tx.prompt.findMany({ where: { brandId, isActive: true }, select: { id: true, text: true } }),
      tx.searchQuery.findMany({
        where: { brandId },
        select: { query: true, clicks: true, impressions: true, position: true },
      }),
      tx.searchQuery.findFirst({ where: { brandId }, select: { periodStart: true, periodEnd: true } }),
    ]);
    return {
      available: googleAvailable(),
      connection: connection
        ? {
            searchConsoleSite: connection.searchConsoleSite,
            availableSites: connection.availableSites,
            status: connection.status,
            statusMessage: connection.statusMessage,
            lastSyncedAt: connection.lastSyncedAt,
            connected: connection.secret !== null,
          }
        : null,
      period,
      ...buildSearchDemand({ prompts, queries, brandTerms: [brand.name, ...brand.aliases] }),
    };
  });
}
