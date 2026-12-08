import { listRecentRuns, requestPromptRuns } from "@acknowleg/domain/visibility";
import { handleOrgRequest } from "@/server/api/handler";
import { ok } from "@/server/api/respond";
import { getJobQueue } from "@/server/job-queue";

type Context = RouteContext<"/api/v1/orgs/[orgId]/brands/[brandId]/runs">;

/** Recent prompt runs and their status (poll after POST). Scope: visibility:read. */
export async function GET(request: Request, { params }: Context) {
  const { orgId, brandId } = await params;
  return handleOrgRequest(request, orgId, async ({ tenant, requestId }) =>
    ok(await listRecentRuns(tenant, brandId), { requestId }),
  );
}

/** Runs every active prompt on every configured engine now (202). Scope: visibility:run. */
export async function POST(request: Request, { params }: Context) {
  const { orgId, brandId } = await params;
  return handleOrgRequest(
    request,
    orgId,
    async ({ tenant, requestId }) =>
      ok(await requestPromptRuns(tenant, getJobQueue(), brandId), { status: 202, requestId }),
    "trigger",
  );
}
