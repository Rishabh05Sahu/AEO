import { exportSheet, type SheetFilter } from "@acknowleg/domain/sheets";
import { requireTenant } from "@/server/tenant";

const STATUSES = ["done", "failed", "skipped", "pending"] as const;

/** COL-09: CSV or JSON of the rows matching the page's filter, as the signed-in member. */
export async function GET(
  request: Request,
  { params }: RouteContext<"/o/[orgSlug]/brands/[brandId]/sheets/[sheetId]/export">,
) {
  const { orgSlug, brandId, sheetId } = await params;
  const ctx = await requireTenant(orgSlug);
  const query = new URL(request.url).searchParams;
  const [columnId, status] = (query.get("cell") ?? "").split(":");
  const filter: SheetFilter = {
    columnId: columnId || undefined,
    status: STATUSES.find((s) => s === status),
    text: query.get("q") || undefined,
  };
  const format = query.get("format") === "json" ? "json" : "csv";
  const { filename, body } = await exportSheet(ctx, brandId, sheetId, format, filter);
  return new Response(body, {
    headers: {
      "content-type": format === "csv" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
