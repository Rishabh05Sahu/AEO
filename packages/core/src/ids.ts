const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True for canonical UUID strings. Identifiers from URLs must pass this before reaching SQL. */
export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}
