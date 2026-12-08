import "server-only";
import { AppError } from "@acknowleg/core";

/** API-06 limits per caller (API key or user) and route class, per minute. */
export const ROUTE_LIMITS = { read: 120, write: 30, trigger: 10 } as const;
export type RouteClass = keyof typeof ROUTE_LIMITS;

const WINDOW_MS = 60_000;
const MAX_KEYS = 50_000;
const windows = new Map<string, { start: number; count: number }>();

export interface RateState {
  limit: number;
  remaining: number;
  /** Seconds until the window resets. */
  reset: number;
}

/**
 * Fixed one-minute windows in this process's memory (single instance; a shared store comes with
 * the AWS deployment). Throws RATE_LIMITED with the state needed for Retry-After.
 */
export function consume(caller: string, routeClass: RouteClass, now = Date.now()): RateState {
  const limit = ROUTE_LIMITS[routeClass];
  const key = `${routeClass}:${caller}`;
  let current = windows.get(key);
  if (!current || now - current.start >= WINDOW_MS) {
    if (windows.size >= MAX_KEYS) windows.clear();
    current = { start: now, count: 0 };
    windows.set(key, current);
  }
  current.count += 1;
  const state = {
    limit,
    remaining: Math.max(0, limit - current.count),
    reset: Math.ceil((current.start + WINDOW_MS - now) / 1000),
  };
  if (current.count > limit) throw new AppError("RATE_LIMITED", "Too many requests; retry after the reset", state);
  return state;
}

export function rateHeaders(state: RateState): Record<string, string> {
  return {
    "ratelimit-limit": String(state.limit),
    "ratelimit-remaining": String(state.remaining),
    "ratelimit-reset": String(state.reset),
  };
}
