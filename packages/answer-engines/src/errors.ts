export type AnswerEngineErrorKind =
  "auth" | "quota" | "rate_limited" | "unavailable" | "invalid_request" | "invalid_response";

const RETRYABLE: ReadonlySet<AnswerEngineErrorKind> = new Set(["rate_limited", "unavailable"]);

/** Classified provider failure. Only transient kinds are retried; billing/auth errors never are. */
export class AnswerEngineError extends Error {
  override readonly name = "AnswerEngineError";
  readonly kind: AnswerEngineErrorKind;
  readonly providerCode: string | null;

  constructor(kind: AnswerEngineErrorKind, message: string, providerCode: string | null = null) {
    super(message);
    this.kind = kind;
    this.providerCode = providerCode;
  }

  get retryable(): boolean {
    return RETRYABLE.has(this.kind);
  }
}
