import { isAppError } from "@acknowleg/core";
import { getCompetitorAdScreenshot } from "@acknowleg/domain/ads";
import { requireTenant } from "@/server/tenant";

/** A saved competitor ad's screenshot, for members of the organization only. */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/o/[orgSlug]/brands/[brandId]/ads/competitors/[competitorId]/screenshots/[adId]">,
) {
  const { orgSlug, brandId, adId } = await params;
  const ctx = await requireTenant(orgSlug);
  try {
    const { body, contentType } = await getCompetitorAdScreenshot(ctx, brandId, adId);
    return new Response(Buffer.from(body), {
      headers: {
        "content-type": contentType,
        "cache-control": "private, max-age=300",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'",
      },
    });
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") return new Response("Not found", { status: 404 });
    throw error;
  }
}
