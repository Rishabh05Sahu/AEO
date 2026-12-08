import { lookup, type LookupAddress } from "node:dns";
import { isIP, type LookupFunction } from "node:net";
import { Agent, fetch } from "undici";
import { isBlockedAddress } from "./address-policy";

export class BlockedDestinationError extends Error {
  override readonly name = "BlockedDestinationError";
}

export class ResponseTooLargeError extends Error {
  override readonly name = "ResponseTooLargeError";
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  userAgent?: string;
  /** Default GET. Redirects are followed only for GET. */
  method?: "GET" | "POST" | "PATCH";
  /** Extra request headers. They are dropped when a redirect leaves the original origin. */
  headers?: Record<string, string>;
  body?: string;
  /**
   * Exact origins (e.g. "http://localhost:8088") exempt from the address and port policy. For
   * a local test CMS in development only; callers must never pass customer input here.
   */
  allowPrivateOrigins?: readonly string[];
}

export interface SafeFetchResult {
  status: number;
  finalUrl: string;
  contentType: string | null;
  body: Uint8Array;
}

const DEFAULTS = { timeoutMs: 10_000, maxBytes: 1_000_000, maxRedirects: 3 } as const;
const DEFAULT_USER_AGENT = "AcknowlegBot/0.1 (+site-audit)";
const ALLOWED_PORTS = new Set(["", "80", "443"]);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * DNS lookup that refuses to connect to blocked addresses. Because the check runs inside the
 * connection's own resolution, DNS rebinding between "check" and "connect" is not possible.
 */
const guardedLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
    if (error) return callback(error, "", 0);
    const denied = addresses.find((entry) => isBlockedAddress(entry.address));
    if (denied || addresses.length === 0) {
      return callback(new BlockedDestinationError(`Destination ${hostname} is not allowed`), "", 0);
    }
    if (options.all) return callback(null, addresses);
    const [first] = addresses;
    return callback(null, first?.address ?? "", first?.family ?? 4);
  });
};

const dispatcher = new Agent({ connect: { lookup: guardedLookup } });
const unguarded = new Agent();

function assertAllowedUrl(url: URL): void {
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new BlockedDestinationError(`Protocol ${url.protocol} is not allowed`);
  }
  if (!ALLOWED_PORTS.has(url.port)) throw new BlockedDestinationError(`Port ${url.port} is not allowed`);
  if (url.username || url.password) throw new BlockedDestinationError("Credentials in URLs are not allowed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  // IP literals bypass DNS, so they are checked here as well.
  if (isIP(host) !== 0 && isBlockedAddress(host)) {
    throw new BlockedDestinationError(`Destination ${host} is not allowed`);
  }
}

/**
 * Fetches a customer-supplied URL with SSRF protections: public destinations only,
 * http(s) on standard ports, bounded redirects, response size and time.
 */
export async function safeFetch(input: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const { timeoutMs, maxBytes, maxRedirects } = { ...DEFAULTS, ...options };
  const signal = AbortSignal.timeout(timeoutMs);
  const method = options.method ?? "GET";
  let url = new URL(input);
  const origin = url.origin;
  const exempt = new Set(options.allowPrivateOrigins ?? []);

  for (let redirects = 0; ; redirects++) {
    const trusted = exempt.has(url.origin);
    if (!trusted) assertAllowedUrl(url);
    const extra = url.origin === origin ? (options.headers ?? {}) : {};
    const response = await fetch(url, {
      dispatcher: trusted ? unguarded : dispatcher,
      method,
      body: method === "GET" ? undefined : options.body,
      redirect: "manual",
      signal,
      headers: { ...extra, "user-agent": options.userAgent ?? DEFAULT_USER_AGENT },
    }).catch(unwrapBlocked);

    const location = response.headers.get("location");
    if (method === "GET" && REDIRECT_STATUSES.has(response.status) && location) {
      await response.body?.cancel();
      if (redirects >= maxRedirects) throw new BlockedDestinationError("Too many redirects");
      url = new URL(location, url);
      continue;
    }

    return {
      status: response.status,
      finalUrl: url.toString(),
      contentType: response.headers.get("content-type"),
      body: await readLimited(response.body as AsyncIterable<Uint8Array> | null, maxBytes),
    };
  }
}

/** undici wraps connection errors in a generic TypeError; surface our policy error instead. */
function unwrapBlocked(error: unknown): never {
  if (error instanceof Error && error.cause instanceof BlockedDestinationError) throw error.cause;
  throw error;
}

/** Node web streams are async-iterable; typed that way so this compiles with DOM and Node libs alike. */
async function readLimited(body: AsyncIterable<Uint8Array> | null, maxBytes: number): Promise<Uint8Array> {
  if (!body) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of body) {
    total += chunk.byteLength;
    if (total > maxBytes) throw new ResponseTooLargeError(`Response exceeds ${maxBytes} bytes`);
    chunks.push(chunk);
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}
