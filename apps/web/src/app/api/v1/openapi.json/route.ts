import { openApiDocument } from "@/server/api/openapi";

/** API-02: the public API description (OpenAPI 3.1). */
export function GET(request: Request) {
  const appUrl = (process.env.APP_URL ?? new URL(request.url).origin).replace(/\/$/, "");
  return Response.json(openApiDocument(appUrl), { headers: { "cache-control": "public, max-age=300" } });
}
