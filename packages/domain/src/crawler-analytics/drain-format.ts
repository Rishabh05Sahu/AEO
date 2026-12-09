import { aiReferralSource, crawlerFor } from "./classify";
import type { LogEntry } from "./log-line";

/**
 * A8: request records pushed by hosts, read into LogEntry (pure). Supported shapes:
 * - Vercel log drains: `{ timestamp, proxy: { method, path, statusCode, userAgent[], referer, clientIp } }`
 * - Cloudflare Logpush (HTTP requests dataset): `{ EdgeStartTimestamp, ClientIP, ClientRequestMethod,
 *   ClientRequestPath | ClientRequestURI, EdgeResponseStatus, ClientRequestReferer, ClientRequestUserAgent }`
 * - Generic JSON: `{ time, ip, method, path, status, referrer, userAgent }`
 * Bodies may be a JSON array or newline-delimited JSON. Anything else is skipped.
 */
export const MAX_DRAIN_RECORDS = 50_000;

type Rec = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : Array.isArray(v) && typeof v[0] === "string" ? v[0] : null);
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null;

/** Epoch seconds, milliseconds or nanoseconds, or an ISO string. */
function toDate(v: unknown): Date | null {
  const n = num(v);
  if (n !== null) {
    const ms = n > 1e17 ? n / 1e6 : n > 1e11 ? n : n * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof v === "string") {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function cleanPath(raw: string | null): string | null {
  if (!raw) return null;
  let path = raw;
  try {
    if (/^https?:\/\//i.test(path)) path = new URL(path).pathname;
  } catch {
    return null;
  }
  path = path.split(/[?#]/)[0] || "/";
  return path.startsWith("/") ? path.slice(0, 500) : null;
}

export function recordToEntry(r: Rec): LogEntry | null {
  let fields: {
    time: unknown;
    ip: unknown;
    method: unknown;
    path: unknown;
    status: unknown;
    referrer: unknown;
    ua: unknown;
  };
  if (r.proxy && typeof r.proxy === "object") {
    const p = r.proxy as Rec;
    fields = {
      time: p.timestamp ?? r.timestamp,
      ip: p.clientIp,
      method: p.method,
      path: p.path,
      status: p.statusCode,
      referrer: p.referer,
      ua: p.userAgent,
    };
  } else if ("ClientRequestUserAgent" in r || "EdgeStartTimestamp" in r) {
    fields = {
      time: r.EdgeStartTimestamp,
      ip: r.ClientIP,
      method: r.ClientRequestMethod,
      path: r.ClientRequestPath ?? r.ClientRequestURI,
      status: r.EdgeResponseStatus ?? r.OriginResponseStatus,
      referrer: r.ClientRequestReferer,
      ua: r.ClientRequestUserAgent,
    };
  } else {
    fields = {
      time: r.time ?? r.timestamp,
      ip: r.ip,
      method: r.method,
      path: r.path,
      status: r.status,
      referrer: r.referrer ?? r.referer,
      ua: r.userAgent ?? r.user_agent,
    };
  }
  const time = toDate(fields.time);
  const path = cleanPath(str(fields.path));
  const status = num(fields.status);
  const userAgent = str(fields.ua);
  if (!time || !path || status === null || status < 100 || status > 599 || !userAgent) return null;
  const referrer = str(fields.referrer);
  return {
    ip: (str(fields.ip) ?? "0.0.0.0").slice(0, 64),
    time,
    method: (str(fields.method) ?? "GET").toUpperCase().slice(0, 10),
    path,
    status,
    referrer: referrer && referrer !== "-" ? referrer.slice(0, 1000) : null,
    userAgent: userAgent.slice(0, 1000),
  };
}

/** Parses a pushed body: JSON array, single object, or NDJSON. */
export function parseDrainBody(text: string): { records: number; entries: LogEntry[] } {
  const trimmed = text.trim();
  let raw: unknown[] = [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      raw = Array.isArray(parsed) ? parsed : [];
    } catch {
      raw = [];
    }
  } else {
    for (const line of trimmed.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        raw.push(JSON.parse(line));
      } catch {
        // Skip lines that are not JSON.
      }
    }
  }
  const records = raw.slice(0, MAX_DRAIN_RECORDS);
  const entries = records
    .filter((r): r is Rec => typeof r === "object" && r !== null && !Array.isArray(r))
    .map(recordToEntry)
    .filter((e): e is LogEntry => e !== null);
  return { records: records.length, entries };
}

/** Only AI crawler requests and visits referred by AI assistants are kept. */
export const isAiRelevant = (e: LogEntry) =>
  crawlerFor(e.userAgent) !== null || aiReferralSource(e.referrer, e.userAgent) !== null;

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const pad = (n: number) => String(n).padStart(2, "0");
const quoted = (v: string) => v.replace(/["\\\r\n]/g, "'");

/** The entry as an Apache/nginx "combined" log line, which the import pipeline reads. */
export function toCombinedLine(e: LogEntry): string {
  const t = e.time;
  const stamp = `${pad(t.getUTCDate())}/${MONTHS[t.getUTCMonth()]}/${t.getUTCFullYear()}:${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())} +0000`;
  const ip = /^[0-9a-fA-F:.]+$/.test(e.ip) ? e.ip : "0.0.0.0";
  const path = e.path.replace(/[\s"]/g, (c) => encodeURIComponent(c));
  return `${ip} - - [${stamp}] "${e.method.replace(/\W/g, "") || "GET"} ${path} HTTP/1.1" ${e.status} 0 "${quoted(e.referrer ?? "-")}" "${quoted(e.userAgent)}"`;
}
