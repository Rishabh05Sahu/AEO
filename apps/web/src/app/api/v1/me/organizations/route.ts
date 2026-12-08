import { listMyOrganizations } from "@acknowleg/domain/organizations";
import { handleUserRequest } from "@/server/api/handler";
import { ok } from "@/server/api/respond";

/** Organizations the authenticated user belongs to, with their role in each. */
export async function GET(request: Request) {
  return handleUserRequest(request, async ({ userId, requestId }) =>
    ok(await listMyOrganizations(userId), { requestId }),
  );
}
