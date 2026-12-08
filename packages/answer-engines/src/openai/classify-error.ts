import { AnswerEngineError, type AnswerEngineErrorKind } from "../errors";
import { openAiErrorSchema } from "./response-schema";

/** Billing and spend errors arrive as HTTP 429 but must never be retried. */
const QUOTA_CODES = new Set([
  "credit_balance_exhausted",
  "insufficient_quota",
  "organization_spend_limit_exceeded",
  "project_spend_limit_exceeded",
  "organization_usage_limit_exceeded",
]);

function kindFor(status: number, code: string | null, type: string | null): AnswerEngineErrorKind {
  if (status === 401 || status === 403) return "auth";
  if (status === 429) {
    return (code && QUOTA_CODES.has(code)) || type === "insufficient_quota" ? "quota" : "rate_limited";
  }
  if (status >= 500) return "unavailable";
  return "invalid_request";
}

/** Maps an OpenAI HTTP error (status + body) to a classified AnswerEngineError. */
export function classifyOpenAiError(status: number, body: string): AnswerEngineError {
  let parsedBody: unknown = null;
  try {
    parsedBody = JSON.parse(body);
  } catch {
    // Non-JSON bodies (e.g. gateway pages) fall through to status-only classification.
  }
  const parsed = openAiErrorSchema.safeParse(parsedBody);
  const code = parsed.success ? (parsed.data.error.code ?? null) : null;
  const type = parsed.success ? (parsed.data.error.type ?? null) : null;
  const message = parsed.success ? parsed.data.error.message : `OpenAI request failed with HTTP ${status}`;
  return new AnswerEngineError(kindFor(status, code, type), message, code);
}
