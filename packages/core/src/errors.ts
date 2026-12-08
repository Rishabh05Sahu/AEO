/**
 * Structured application errors. Every expected failure is an AppError with a stable code;
 * transport layers (route handlers, server actions, workers) map codes to responses.
 */
export const ERROR_CODES = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION_FAILED: 422,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.details = details;
  }

  get httpStatus(): number {
    return ERROR_CODES[this.code];
  }
}

export const unauthenticated = (message = "Authentication required") => new AppError("UNAUTHENTICATED", message);

export const forbidden = (message = "You do not have permission to perform this action") =>
  new AppError("FORBIDDEN", message);

/** Also used for cross-tenant access so that resource existence is not disclosed. */
export const notFound = (resource: string) => new AppError("NOT_FOUND", `${resource} not found`);

export const validationFailed = (message: string, details?: unknown) =>
  new AppError("VALIDATION_FAILED", message, details);

export const conflict = (message: string) => new AppError("CONFLICT", message);

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
