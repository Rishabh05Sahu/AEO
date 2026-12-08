import { isAppError, unauthenticated } from "@acknowleg/core";
import { authenticateApiKey, hashApiKey } from "@acknowleg/domain/api-keys";
import { handleMcpMessage } from "@acknowleg/domain/mcp";
import { consume, rateHeaders, type RateState } from "@/server/api/rate-limits";
import { getJobQueue } from "@/server/job-queue";

const BEARER = /^Bearer\s+(\S+)$/i;
const MAX_BODY = 64 * 1024;

const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

/**
 * API-08 MCP endpoint (Streamable HTTP, stateless). Authenticated with an organization API key
 * (`Authorization: Bearer agp_live_…`); tools act with the key's scopes. Browser origins other than
 * the app are refused (DNS-rebinding protection).
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const appOrigin = new URL(process.env.APP_URL ?? request.url).origin;
  if (origin && origin !== appOrigin) return json({ error: "Origin not allowed" }, 403);
  let rate: RateState | undefined;
  try {
    const bearer = BEARER.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!bearer) throw unauthenticated("An API key is required");
    const tenant = await authenticateApiKey(bearer);
    rate = consume(`key:${hashApiKey(bearer).slice(0, 32)}`, "write");
    const text = await request.text();
    if (text.length > MAX_BODY)
      return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" } }, 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json(
        { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
        400,
        rateHeaders(rate),
      );
    }
    const reply = await handleMcpMessage(tenant, body, { queue: getJobQueue() });
    if (reply === null) return new Response(null, { status: 202, headers: rateHeaders(rate) });
    return json(reply, 200, rateHeaders(rate));
  } catch (error) {
    if (isAppError(error) && error.code === "UNAUTHENTICATED") {
      return json({ error: error.message }, 401, { "www-authenticate": 'Bearer realm="acknowleg"' });
    }
    if (isAppError(error) && error.code === "RATE_LIMITED") {
      const state = error.details as RateState;
      return json({ error: error.message }, 429, { ...rateHeaders(state), "retry-after": String(state.reset) });
    }
    throw error;
  }
}

export function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
