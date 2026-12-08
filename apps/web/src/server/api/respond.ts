import "server-only";
import { AppError, createLogger, isAppError } from "@acknowleg/core";

const log = createLogger("api");

export const REQUEST_ID_HEADER = "x-request-id";

/** Success envelope: `{ data, meta? }` (docs/api/api-conventions.md). */
export function ok(data: unknown, init?: { status?: number; requestId?: string }): Response {
  const status = init?.status ?? 200;
  if (status === 204) return new Response(null, { status, headers: idHeader(init?.requestId) });
  return Response.json({ data }, { status, headers: idHeader(init?.requestId) });
}

/** Error envelope: `{ error: { code, message, details?, requestId } }`. Internals are never exposed. */
export function fail(error: unknown, requestId: string): Response {
  const appError = isAppError(error) ? error : new AppError("INTERNAL", "Internal server error");
  if (!isAppError(error) || appError.code === "INTERNAL") {
    log.error({ err: error, requestId }, "api request failed");
  }
  const body = {
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details === undefined ? {} : { details: appError.details }),
      requestId,
    },
  };
  return Response.json(body, { status: appError.httpStatus, headers: idHeader(requestId) });
}

function idHeader(requestId: string | undefined): HeadersInit {
  return requestId ? { [REQUEST_ID_HEADER]: requestId } : {};
}
