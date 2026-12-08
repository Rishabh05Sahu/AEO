import "server-only";

/**
 * Fixed-window counter per key, in this process's memory. Enough to blunt floods from one source
 * on a single instance; several instances each keep their own count (a shared store comes with the
 * AWS deployment, Phase 15).
 */
export function createRateLimiter(limit: number, windowMs: number, maxKeys = 50_000) {
  const windows = new Map<string, { start: number; count: number }>();
  return (key: string, now = Date.now()): boolean => {
    const current = windows.get(key);
    if (!current || now - current.start >= windowMs) {
      if (windows.size >= maxKeys) windows.clear();
      windows.set(key, { start: now, count: 1 });
      return true;
    }
    current.count += 1;
    return current.count <= limit;
  };
}
