import { gunzipSync } from "node:zlib";
import { createLogger, isAppError } from "@statwide/core";
import { drainVerification, MAX_DRAIN_BODY_BYTES, receiveDrainPush } from "@statwide/domain/crawler-analytics";

export const dynamic = "force-dynamic";

const log = createLogger("log-drain");

/** Echoes Vercel's verification value when the drain has one. */
const headers = (verifyCode: string | null | undefined): HeadersInit =>
  verifyCode ? { "x-vercel-verify": verifyCode } : {};

/** Verification handshake (Vercel checks the endpoint before saving a drain). */
export async function GET(_request: Request, { params }: RouteContext<"/api/logs/drain/[token]">) {
  const receipt = await drainVerification((await params).token);
  if (receipt.status === "unknown") return new Response("Not found", { status: 404 });
  return new Response("ok", { headers: headers(receipt.status === "verify" ? receipt.verifyCode : null) });
}

/**
 * A8 log drain: a host pushes request logs here (Vercel log drain, Cloudflare Logpush HTTP, or JSON).
 * The secret token in the URL identifies the brand. Bodies may be gzip-compressed.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/logs/drain/[token]">) {
  const { token } = await params;
  const verify = await drainVerification(token);
  if (verify.status === "unknown") return new Response("Not found", { status: 404 });
  const extra = headers(verify.status === "verify" ? verify.verifyCode : null);
  try {
    const raw = Buffer.from(await request.arrayBuffer());
    if (raw.length > MAX_DRAIN_BODY_BYTES) return new Response("Payload too large", { status: 413, headers: extra });
    const gzip = raw[0] === 0x1f && raw[1] === 0x8b;
    const body = (gzip ? gunzipSync(raw, { maxOutputLength: MAX_DRAIN_BODY_BYTES * 4 }) : raw).toString("utf8");
    const receipt = await receiveDrainPush(token, body);
    return Response.json(receipt, { headers: extra });
  } catch (error) {
    if (isAppError(error) && error.code === "VALIDATION_FAILED")
      return new Response(error.message, { status: 413, headers: extra });
    log.error({ err: error }, "log drain push failed");
    return new Response("Could not read the push", { status: 400, headers: extra });
  }
}
