import { createPrompt, listPrompts } from "@statwide/domain/prompts";
import { handleOrgRequest, readJson } from "@/server/api/handler";
import { ok } from "@/server/api/respond";

type Context = RouteContext<"/api/v1/orgs/[orgId]/brands/[brandId]/prompts">;

/** Tracked prompts. Scope: brand:read. */
export async function GET(request: Request, { params }: Context) {
  const { orgId, brandId } = await params;
  return handleOrgRequest(request, orgId, async ({ tenant, requestId }) =>
    ok(await listPrompts(tenant, brandId), { requestId }),
  );
}

/** Adds a prompt `{ text, country?, language? }`. Scope: prompt:write. */
export async function POST(request: Request, { params }: Context) {
  const { orgId, brandId } = await params;
  return handleOrgRequest(request, orgId, async ({ tenant, requestId }) =>
    ok(await createPrompt(tenant, brandId, await readJson(request)), { status: 201, requestId }),
  );
}
