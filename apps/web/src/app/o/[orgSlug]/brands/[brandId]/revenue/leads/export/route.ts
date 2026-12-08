import { isAppError } from "@acknowleg/core";
import { AI_TOUCHES, leadsCsv } from "@acknowleg/domain/leads";
import { loadBrand } from "@/modules/brands/load-brand";

export const dynamic = "force-dynamic";

/** Byte-order mark: Excel then opens the UTF-8 CSV with the right characters. */
const BOM = String.fromCharCode(0xfeff);

/** CSV of the brand's leads (members with revenue access). Cells are formula-safe. */
export async function GET(
  request: Request,
  { params }: RouteContext<"/o/[orgSlug]/brands/[brandId]/revenue/leads/export">,
) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const ai = new URL(request.url).searchParams.get("ai");
  try {
    const csv = await leadsCsv(ctx, brand.id, {
      days: 365,
      ...(ai && (AI_TOUCHES as readonly string[]).includes(ai) ? { aiTouch: ai } : {}),
    });
    return new Response(`${BOM}${csv}`, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    if (isAppError(error) && error.code === "FORBIDDEN") return new Response("Forbidden", { status: 403 });
    throw error;
  }
}
