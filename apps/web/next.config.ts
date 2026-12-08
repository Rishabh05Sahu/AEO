import { existsSync } from "node:fs";
import type { NextConfig } from "next";

// Local development reads the monorepo root .env; deployed environments inject real variables.
const rootEnv = new URL("../../.env", import.meta.url);
if (process.env.NODE_ENV !== "production" && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// Production-only browser protections (development needs eval for fast refresh).
// Paddle.js loads from cdn.paddle.com and opens its checkout in a *.paddle.com frame.
// form-action is left unset: server actions redirect to Shopify/HubSpot OAuth after submit.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdn.paddle.com",
  "style-src 'self' 'unsafe-inline' https://cdn.paddle.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.paddle.com",
  "frame-src https://*.paddle.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  headers() {
    if (process.env.NODE_ENV !== "production") return Promise.resolve([]);
    return Promise.resolve([{ source: "/:path*", headers: SECURITY_HEADERS }]);
  },
  // Internal workspace packages ship TypeScript source (ADR 0002).
  transpilePackages: [
    "@acknowleg/core",
    "@acknowleg/db",
    "@acknowleg/tenancy",
    "@acknowleg/domain",
    "@acknowleg/jobs",
    "@acknowleg/answer-engines",
  ],
  serverExternalPackages: ["pg", "@prisma/adapter-pg", "pino", "pg-boss"],
  typedRoutes: true,
  poweredByHeader: false,
  // Enables forbidden() for permission-gated pages.
  experimental: {
    authInterrupts: true,
    // Access-log uploads (up to 10 MB, @acknowleg/domain MAX_LOG_BYTES) plus form overhead. The proxy's
    // own request buffer (proxyClientMaxBodySize) stays at its 10 MB default.
    serverActions: { bodySizeLimit: "11mb" },
  },
};

export default nextConfig;
