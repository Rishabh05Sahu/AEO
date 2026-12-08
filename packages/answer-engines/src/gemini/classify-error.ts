import { AnswerEngineError, type AnswerEngineErrorKind } from "../errors";
import { googleErrorSchema } from "./response-schema";

const AUTH_STATUSES = new Set(["UNAUTHENTICATED", "PERMISSION_DENIED"]);
// An invalid key arrives as HTTP 400 INVALID_ARGUMENT, identified only by this reason.
const AUTH_REASONS = new Set(["API_KEY_INVALID", "API_KEY_SERVICE_BLOCKED"]);

function kindFor(httpStatus: number, status: string | undefined, reasons: string[]): AnswerEngineErrorKind {
  if (httpStatus === 401 || httpStatus === 403 || (status && AUTH_STATUSES.has(status))) return "auth";
  if (reasons.some((reason) => AUTH_REASONS.has(reason))) return "auth";
  // RESOURCE_EXHAUSTED covers per-minute and daily quotas; a bounded retry with backoff is safe.
  if (httpStatus === 429) return "rate_limited";
  if (httpStatus >= 500) return "unavailable";
  return "invalid_request";
}

/** Maps a Gemini API HTTP error to a classified AnswerEngineError (verified on real 400/404 bodies). */
export function classifyGeminiError(httpStatus: number, body: string): AnswerEngineError {
  let json: unknown = null;
  try {
    json = JSON.parse(body);
  } catch {
    // Non-JSON gateway errors are classified by HTTP status alone.
  }
  const parsed = googleErrorSchema.safeParse(json);
  if (!parsed.success) {
    return new AnswerEngineError(kindFor(httpStatus, undefined, []), `Gemini request failed with HTTP ${httpStatus}`);
  }
  const { message, status, details } = parsed.data.error;
  const reasons = (details ?? []).flatMap((detail) => (detail.reason ? [detail.reason] : []));
  return new AnswerEngineError(kindFor(httpStatus, status, reasons), message, reasons[0] ?? status ?? null);
}
