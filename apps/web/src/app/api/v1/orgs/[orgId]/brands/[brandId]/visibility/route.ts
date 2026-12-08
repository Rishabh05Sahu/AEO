import { getVisibilityOverview } from "@acknowleg/domain/visibility";
import { handleOrgRequest } from "@/server/api/handler";
import { ok } from "@/server/api/respond";
import { daysParam } from "@/server/api/params";

type Context = RouteContext<"/api/v1/orgs/[orgId]/brands/[brandId]/visibility">;

/** Brand visibility over the last `days` (7, 30 or 90; default 30). Scope: visibility:read. */
export async function GET(request: Request, { params }: Context) {
  const { orgId, brandId } = await params;
  return handleOrgRequest(request, orgId, async ({ tenant, requestId }) =>
    ok(await getVisibilityOverview(tenant, brandId, daysParam(request, [7, 30, 90], 30)), { requestId }),
  );
}
