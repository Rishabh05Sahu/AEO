import { createLogger, isAppError } from "@acknowleg/core";
import { recordLead } from "@acknowleg/domain/leads";
import { getJobQueue } from "@/server/job-queue";
import { createRateLimiter } from "@/server/rate-limit";

const log = createLogger("leads");
const MAX_BODY = 16_384;
// 10 submissions a minute per browser address and site key; 300 an hour per site key.
const perVisitor = createRateLimiter(10, 60_000);
const perSite = createRateLimiter(300, 60 * 60_000);

function cors(origin: string | null, status: number) {
  const headers: Record<string, string> = { "cache-control": "no-store" };
  if (origin) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "POST";
    headers["access-control-allow-headers"] = "content-type";
    headers.vary = "origin";
  }
  return new Response(null, { status, headers });
}

export function OPTIONS(request: Request) {
  return cors(request.headers.get("origin"), 204);
}

/**
 * LEAD-01 public endpoint for form submissions from the tracking script (text/plain JSON). The
 * site key and allowed hosts are checked in the domain service. Errors carry no detail.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const text = await request.text();
  if (text.length > MAX_BODY) return cors(origin, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return cors(origin, 400);
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const key = typeof (body as { k?: unknown })?.k === "string" ? (body as { k: string }).k : "";
  if (!perVisitor(`${ip}|${key}`) || !perSite(key)) return cors(origin, 429);
  try {
    await recordLead(body, { origin, queue: getJobQueue() });
    return cors(origin, 204);
  } catch (error) {
    if (!isAppError(error)) {
      log.error({ err: error }, "lead capture failed");
      return cors(origin, 500);
    }
    const status = { VALIDATION_FAILED: 400, NOT_FOUND: 404, FORBIDDEN: 403 }[error.code as string] ?? 400;
    return cors(origin, status);
  }
}
