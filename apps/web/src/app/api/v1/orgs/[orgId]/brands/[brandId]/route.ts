import { deleteBrand, getBrand, updateBrand } from "@acknowleg/domain/brands";
import { handleOrgRequest, readJson } from "@/server/api/handler";
import { ok } from "@/server/api/respond";

type Context = RouteContext<"/api/v1/orgs/[orgId]/brands/[brandId]">;

export async function GET(request: Request, { params }: Context) {
  const { orgId, brandId } = await params;
  return handleOrgRequest(request, orgId, async ({ tenant, requestId }) =>
    ok(await getBrand(tenant, brandId), { requestId }),
  );
}

export async function PATCH(request: Request, { params }: Context) {
  const { orgId, brandId } = await params;
  return handleOrgRequest(request, orgId, async ({ tenant, requestId }) =>
    ok(await updateBrand(tenant, brandId, await readJson(request)), { requestId }),
  );
}

export async function DELETE(request: Request, { params }: Context) {
  const { orgId, brandId } = await params;
  return handleOrgRequest(request, orgId, async ({ tenant, requestId }) => {
    await deleteBrand(tenant, brandId);
    return ok(null, { status: 204, requestId });
  });
}
