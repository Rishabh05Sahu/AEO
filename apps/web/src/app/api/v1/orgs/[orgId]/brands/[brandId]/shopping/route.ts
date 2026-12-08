import { getShopping } from "@acknowleg/domain/shopping";
import { handleOrgRequest } from "@/server/api/handler";
import { ok } from "@/server/api/respond";
import { daysParam } from "@/server/api/params";

type Context = RouteContext<"/api/v1/orgs/[orgId]/brands/[brandId]/shopping">;

/** Catalog products in AI answers, price accuracy and listing health (days 30 or 90). Scope: visibility:read. */
export async function GET(request: Request, { params }: Context) {
  const { orgId, brandId } = await params;
  return handleOrgRequest(request, orgId, async ({ tenant, requestId }) =>
    ok(await getShopping(tenant, brandId, { days: daysParam(request, [30, 90], 30) }), { requestId }),
  );
}
