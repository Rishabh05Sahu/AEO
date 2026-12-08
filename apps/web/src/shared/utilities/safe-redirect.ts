import type { Route } from "next";

/**
 * Accepts only same-site relative paths for post-login redirects, preventing open redirects
 * ("//evil.com", "https://...", "/\evil.com").
 */
export function safeRedirectPath(value: unknown, fallback: Route = "/"): Route {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  return value as Route;
}
