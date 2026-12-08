import { createBrand, listBrands } from "@acknowleg/domain/brands";
import { handleOrgRequest, readJson } from "@/server/api/handler";
import { ok } from "@/server/api/respond";

type Context = RouteContext<"/api/v1/orgs/[orgId]/brands">;

export async function GET(request: Request, { params }: Context) {
  const { orgId } = await params;
  return handleOrgRequest(request, orgId, async ({ tenant, requestId }) => ok(await listBrands(tenant), { requestId }));
}

export async function POST(request: Request, { params }: Context) {
  const { orgId } = await params;
  return handleOrgRequest(request, orgId, async ({ tenant, requestId }) => {
    const body = await readJson(request);
    return ok(await createBrand(tenant, body), { status: 201, requestId });
  });
}
