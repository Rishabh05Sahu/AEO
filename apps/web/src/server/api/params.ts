import "server-only";
import { validationFailed } from "@acknowleg/core";

/** `?days=` restricted to the values a resource supports. */
export function daysParam(request: Request, allowed: readonly number[], fallback: number): number {
  const raw = new URL(request.url).searchParams.get("days");
  if (raw === null) return fallback;
  const days = Number(raw);
  if (!allowed.includes(days)) throw validationFailed(`days must be one of ${allowed.join(", ")}`);
  return days;
}
