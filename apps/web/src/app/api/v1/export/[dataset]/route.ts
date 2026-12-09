import { unauthenticated, validationFailed } from "@statwide/core";
import { authenticateApiKey, hashApiKey } from "@statwide/domain/api-keys";
import { exportDataset, parseExportDays } from "@statwide/domain/exports";
import { consume, rateHeaders } from "@/server/api/rate-limits";
import { fail, REQUEST_ID_HEADER } from "@/server/api/respond";

export const dynamic = "force-dynamic";

const BEARER = /^Bearer\s+(\S+)$/i;

/**
 * A14 BI export: GET /api/v1/export/{results|visibility}?brand=<id>&days=90 → CSV.
 * Authenticated with an API key. The key may also come as `?key=` for tools that cannot send
 * headers (Google Sheets IMPORTDATA, Looker Studio via Sheets), but only a key whose sole scope is
 * export:read, so a URL that leaks can read exports and nothing else.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/v1/export/[dataset]">) {
  const requestId = crypto.randomUUID();
  try {
    const url = new URL(request.url);
    const header = BEARER.exec(request.headers.get("authorization") ?? "")?.[1];
    const token = header ?? url.searchParams.get("key");
    if (!token) throw unauthenticated("API key required");
    const tenant = await authenticateApiKey(token);
    if (!header && !(tenant.scopes?.size === 1 && tenant.scopes.has("export:read")))
      throw unauthenticated("Only a key with just the BI export scope may be sent in the URL");
    const rate = consume(`key:${hashApiKey(token).slice(0, 32)}`, "read");
    const brandId = url.searchParams.get("brand");
    if (!brandId) throw validationFailed("brand is required");
    const { dataset } = await params;
    const result = await exportDataset(tenant, brandId, dataset, parseExportDays(url.searchParams.get("days")));
    return new Response(result.csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `inline; filename="${result.filename}"`,
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "x-export-truncated": String(result.truncated),
        [REQUEST_ID_HEADER]: requestId,
        ...rateHeaders(rate),
      },
    });
  } catch (error) {
    return fail(error, requestId);
  }
}
