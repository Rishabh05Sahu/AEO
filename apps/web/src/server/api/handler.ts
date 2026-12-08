import "server-only";
import { forbidden, isAppError, notFound, unauthenticated, validationFailed } from "@acknowleg/core";
import { authenticateApiKey, hashApiKey, requestHash, withIdempotency } from "@acknowleg/domain/api-keys";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { getAuth } from "../auth";
import { consume, rateHeaders, type RateState, type RouteClass } from "./rate-limits";
import { fail, REQUEST_ID_HEADER } from "./respond";

export interface UserApiContext {
  requestId: string;
  userId: string;
}

export interface OrgApiContext {
  requestId: string;
  tenant: TenantContext;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * Wraps an authenticated API route: correlation id, CSRF origin check for cookie-authenticated
 * mutations, session verification and error mapping to the standard envelope.
 */
export async function handleUserRequest(
  request: Request,
  handler: (ctx: UserApiContext) => Promise<Response>,
): Promise<Response> {
  const requestId = resolveRequestId(request);
  try {
    assertSameOrigin(request);
    const session = await getAuth().api.getSession({ headers: request.headers });
    if (!session) throw unauthenticated();
    return await handler({ requestId, userId: session.user.id });
  } catch (error) {
    return fail(error, requestId);
  }
}

const BEARER = /^Bearer\s+(\S+)$/i;

/** The tenant context for an org route: an API key (scoped, no cookies) or the session member. */
async function resolveOrgCaller(request: Request, organizationId: string) {
  const bearer = BEARER.exec(request.headers.get("authorization") ?? "")?.[1];
  if (bearer) {
    const tenant = await authenticateApiKey(bearer);
    // A key only ever works for its own organization; another org looks like one that does not exist.
    if (tenant.organizationId !== organizationId) throw notFound("Organization");
    return { tenant, caller: `key:${hashApiKey(bearer).slice(0, 32)}` };
  }
  assertSameOrigin(request);
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) throw unauthenticated();
  return { tenant: await resolveTenantById(session.user.id, organizationId), caller: `user:${session.user.id}` };
}

/**
 * API-05: a POST carrying `Idempotency-Key` runs once per organization and key for 24 hours; a retry
 * gets the stored response with `Idempotent-Replayed: true`. Without the header it runs as usual.
 */
async function runIdempotent(
  request: Request,
  tenant: TenantContext,
  requestId: string,
  run: () => Promise<Response>,
): Promise<Response> {
  const key = request.headers.get("idempotency-key");
  if (request.method !== "POST" || key === null) return run();
  const hash = requestHash(request.method, new URL(request.url).pathname, await request.clone().text());
  let original: Response | undefined;
  const outcome = await withIdempotency(tenant, key, hash, async () => {
    original = await run();
    const body: unknown =
      original.status === 204
        ? null
        : await original
            .clone()
            .json()
            .catch(() => null);
    return { status: original.status, body };
  });
  if (original) return original;
  return Response.json(outcome.body, {
    status: outcome.status,
    headers: { "idempotent-replayed": "true", [REQUEST_ID_HEADER]: requestId },
  });
}

/**
 * Org-scoped API route (API-01/06): authenticates with an API key or the session, rate-limits per
 * caller and route class (RateLimit-* headers on every response, Retry-After on 429), and maps
 * errors to the standard envelope.
 */
export async function handleOrgRequest(
  request: Request,
  organizationId: string,
  handler: (ctx: OrgApiContext) => Promise<Response>,
  routeClass: RouteClass = request.method === "GET" ? "read" : "write",
): Promise<Response> {
  const requestId = resolveRequestId(request);
  let rate: RateState | undefined;
  try {
    const { tenant, caller } = await resolveOrgCaller(request, organizationId);
    rate = consume(caller, routeClass);
    const response = await runIdempotent(request, tenant, requestId, () => handler({ requestId, tenant }));
    for (const [k, v] of Object.entries(rateHeaders(rate))) response.headers.set(k, v);
    return response;
  } catch (error) {
    const response = fail(error, requestId);
    if (isAppError(error) && error.code === "RATE_LIMITED") {
      const state = error.details as RateState;
      for (const [k, v] of Object.entries(rateHeaders(state))) response.headers.set(k, v);
      response.headers.set("retry-after", String(state.reset));
    } else if (rate) {
      for (const [k, v] of Object.entries(rateHeaders(rate))) response.headers.set(k, v);
    }
    return response;
  }
}

export async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    throw validationFailed("Content-Type must be application/json");
  }
  try {
    return await request.json();
  } catch {
    throw validationFailed("Request body is not valid JSON");
  }
}

function resolveRequestId(request: Request): string {
  const incoming = request.headers.get(REQUEST_ID_HEADER);
  return incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : crypto.randomUUID();
}

function assertSameOrigin(request: Request): void {
  if (SAFE_METHODS.has(request.method)) return;
  const origin = request.headers.get("origin");
  const expected = new URL(process.env.APP_URL ?? request.url).origin;
  if (origin !== null && origin !== expected) throw forbidden("Cross-origin request rejected");
}
