import { pino, type Logger } from "pino";

export type { Logger };

const REDACTED_PATHS = [
  "password",
  "*.password",
  "token",
  "*.token",
  "authorization",
  "*.authorization",
  "cookie",
  "*.cookie",
  "secret",
  "*.secret",
];

const root = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: process.env.SERVICE_NAME ?? "agp" },
  redact: { paths: REDACTED_PATHS, censor: "[redacted]" },
  timestamp: pino.stdTimeFunctions.isoTime,
});

/** Child logger for a component. Add request/job/tenant identifiers via `.child({...})`. */
export function createLogger(component: string): Logger {
  return root.child({ component });
}
