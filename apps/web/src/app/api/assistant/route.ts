import { createLogger, isAppError } from "@acknowleg/core";
import { askAssistant, getAssistantConfig } from "@acknowleg/domain/assistant";
import { createRateLimiter } from "@/server/rate-limit";

const log = createLogger("assistant");
const MAX_BODY = 4096;
// Each reply is a paid model call: 6 a minute per browser address and site key, 600 an hour per site.
const perVisitor = createRateLimiter(6, 60_000);
const perSite = createRateLimiter(600, 60 * 60_000);

function headers(origin: string | null): Record<string, string> {
  const h: Record<string, string> = { "cache-control": "no-store", "content-type": "application/json" };
  if (origin) {
    h["access-control-allow-origin"] = origin;
    h["access-control-allow-methods"] = "GET, POST";
    h["access-control-allow-headers"] = "content-type";
    h.vary = "origin";
  }
  return h;
}
const reply = (origin: string | null, status: number, body: unknown = null) =>
  new Response(body === null ? null : JSON.stringify(body), { status, headers: headers(origin) });

function failure(origin: string | null, error: unknown) {
  if (!isAppError(error)) {
    log.error({ err: error }, "assistant request failed");
    return reply(origin, 500, { error: "unavailable" });
  }
  const status = { VALIDATION_FAILED: 400, NOT_FOUND: 404, FORBIDDEN: 403, CONFLICT: 409 }[error.code as string] ?? 400;
  return reply(origin, status, { error: error.code === "CONFLICT" ? error.message : "unavailable" });
}

export function OPTIONS(request: Request) {
  return reply(request.headers.get("origin"), 204);
}

/** LEAD-05 widget config: GET /api/assistant?k=<site key>&u=<page url>. */
export async function GET(request: Request) {
  const origin = request.headers.get("origin");
  const params = new URL(request.url).searchParams;
  try {
    return reply(origin, 200, await getAssistantConfig({ k: params.get("k") ?? "", u: params.get("u") ?? "" }, origin));
  } catch (error) {
    if (error instanceof TypeError) return reply(origin, 400, { error: "unavailable" });
    return failure(origin, error);
  }
}

/** LEAD-05 one visitor message (text/plain JSON from the widget). */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const text = await request.text();
  if (text.length > MAX_BODY) return reply(origin, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(origin, 400);
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const key = typeof (body as { k?: unknown })?.k === "string" ? (body as { k: string }).k : "";
  if (!perVisitor(`${ip}|${key}`) || !perSite(key)) return reply(origin, 429, { error: "busy" });
  try {
    return reply(origin, 200, await askAssistant(body, { origin }));
  } catch (error) {
    return failure(origin, error);
  }
}
