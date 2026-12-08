import { isAppError } from "@acknowleg/core";
import { exportOrganizationData } from "@acknowleg/domain/organizations";
import { requireTenant } from "@/server/tenant";

export const dynamic = "force-dynamic";

/** Owner-only download of everything stored for the organization (JSON). */
export async function GET(_request: Request, { params }: RouteContext<"/o/[orgSlug]/settings/organization/export">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  try {
    const body = await exportOrganizationData(ctx);
    const date = new Date().toISOString().slice(0, 10);
    return new Response(body, {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="${ctx.organizationSlug}-export-${date}.json"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    if (isAppError(error) && error.code === "FORBIDDEN") return new Response("Forbidden", { status: 403 });
    throw error;
  }
}
