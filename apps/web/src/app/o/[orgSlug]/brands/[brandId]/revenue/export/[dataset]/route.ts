import { isAppError } from "@statwide/core";
import { exportDataset, parseExportDays } from "@statwide/domain/exports";
import { loadBrand } from "@/modules/brands/load-brand";

export const dynamic = "force-dynamic";

/** Byte-order mark: Excel then opens the UTF-8 CSV with the right characters. */
const BOM = String.fromCharCode(0xfeff);

/** A14: the same daily dataset as the BI export API, downloaded in the app (session). */
export async function GET(
  request: Request,
  { params }: RouteContext<"/o/[orgSlug]/brands/[brandId]/revenue/export/[dataset]">,
) {
  const { orgSlug, brandId, dataset } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  try {
    const result = await exportDataset(
      ctx,
      brand.id,
      dataset,
      parseExportDays(new URL(request.url).searchParams.get("days")),
    );
    return new Response(`${BOM}${result.csv}`, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${result.filename}"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    if (isAppError(error) && error.code === "FORBIDDEN") return new Response("Forbidden", { status: 403 });
    if (isAppError(error) && (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED"))
      return new Response(error.message, { status: error.httpStatus });
    throw error;
  }
}
