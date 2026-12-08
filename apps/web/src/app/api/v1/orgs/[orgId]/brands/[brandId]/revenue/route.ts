import { getRevenue } from "@acknowleg/domain/revenue";
import { handleOrgRequest } from "@/server/api/handler";
import { ok } from "@/server/api/respond";
import { daysParam } from "@/server/api/params";

type Context = RouteContext<"/api/v1/orgs/[orgId]/brands/[brandId]/revenue">;

/** AI-attributed funnel by class (direct/assisted/influenced; days 30, 90 or 365). Scope: revenue:read. */
export async function GET(request: Request, { params }: Context) {
  const { orgId, brandId } = await params;
  return handleOrgRequest(request, orgId, async ({ tenant, requestId }) => {
    const { site, ...data } = await getRevenue(tenant, brandId, { days: daysParam(request, [30, 90, 365], 90) });
    // The public site key is configuration, not a result; it stays in the app.
    return ok({ ...data, trackingEnabled: site !== null }, { requestId });
  });
}
