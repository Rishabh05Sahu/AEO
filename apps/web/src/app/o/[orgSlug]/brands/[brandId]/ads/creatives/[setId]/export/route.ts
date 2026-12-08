import { isAppError } from "@acknowleg/core";
import { exportApprovedCreatives } from "@acknowleg/domain/ads";
import { requireTenant } from "@/server/tenant";

/** ADV-07: approved ad copy as CSV (Google Ads Editor columns for responsive search ads). */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/o/[orgSlug]/brands/[brandId]/ads/creatives/[setId]/export">,
) {
  const { orgSlug, brandId, setId } = await params;
  const ctx = await requireTenant(orgSlug);
  try {
    const { filename, csv } = await exportApprovedCreatives(ctx, brandId, setId);
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") return new Response("Not found", { status: 404 });
    if (isAppError(error) && error.code === "VALIDATION_FAILED") return new Response(error.message, { status: 400 });
    throw error;
  }
}
