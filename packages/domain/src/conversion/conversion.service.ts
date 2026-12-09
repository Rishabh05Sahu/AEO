import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { getChannelResults } from "../results/results.service";
import { getVisibilityOverview } from "../visibility/visibility.service";
import { buildConversion, CONVERSION_VERSION } from "./conversion";

/**
 * CNV-01: AI visibility, AI traffic, leads, orders and revenue for one brand and period, per
 * assistant. Needs both visibility and revenue read access.
 */
export async function getConversion(ctx: TenantContext, brandId: string, options: { days?: number } = {}) {
  assertPermission(ctx, "visibility:read");
  assertPermission(ctx, "revenue:read");
  const results = await getChannelResults(ctx, brandId, options);
  const visibility = await getVisibilityOverview(ctx, brandId, results.days);
  return {
    ...buildConversion({ engines: visibility.engines, results: results.rows }),
    days: results.days,
    tracking: results.tracking,
    storeConnections: results.storeConnections,
    version: CONVERSION_VERSION,
  };
}
