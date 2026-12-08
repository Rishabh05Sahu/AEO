import { z } from "zod";
import { DEFAULT_META_GRAPH_VERSION } from "../ads/ad-library/meta-ad-library";
import type { CmsHttp } from "../content/cms/cms-http";

export const metaGraphVersion = () => process.env.META_GRAPH_VERSION?.trim() || DEFAULT_META_GRAPH_VERSION;
export const graphUrl = (path: string) => `https://graph.facebook.com/${metaGraphVersion()}${path}`;

export class MetaError extends Error {
  override readonly name = "MetaError";
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly code: number | null = null,
  ) {
    super(message);
  }
}

const errorSchema = z.object({
  error: z.object({
    message: z.string(),
    code: z.number().optional(),
    error_subcode: z.number().optional(),
    is_transient: z.boolean().optional(),
  }),
});

/** Meta error codes meaning the token is no longer valid (expired, revoked, password change). */
const AUTH_CODES = new Set([102, 190]);
/** Throttling and temporary errors. */
const RETRY_CODES = new Set([1, 2, 4, 17, 32, 341, 613, 80000, 80003, 80004]);

/** Removes access tokens from any text before it is logged or stored. */
export const redact = (text: string) =>
  text.replace(/access_token=[^&"'\s\\]+/g, "access_token=REDACTED").replace(/EAA[A-Za-z0-9]{20,}/g, "EAA…");

function failure(status: number, body: string): MetaError {
  const parsed = errorSchema.safeParse(
    (() => {
      try {
        return JSON.parse(body) as unknown;
      } catch {
        return null;
      }
    })(),
  );
  if (parsed.success) {
    const { message, code = null, is_transient } = parsed.data.error;
    if (code !== null && AUTH_CODES.has(code))
      return new MetaError("Meta access expired or was revoked; connect Meta again from the Ads tab", false, code);
    if (code === 10 || code === 200)
      return new MetaError(`Meta did not allow this (missing permission): ${redact(message)}`, false, code);
    const retryable = Boolean(is_transient) || (code !== null && RETRY_CODES.has(code)) || status >= 500;
    return new MetaError(`Meta: ${redact(message)}`.slice(0, 400), retryable, code);
  }
  return new MetaError(`Meta returned HTTP ${status}`, status === 429 || status >= 500);
}

/** Graph API calls with one access token, sent in the Authorization header (never in URLs). */
export class MetaGraph {
  constructor(
    private readonly token: string,
    private readonly http: CmsHttp,
  ) {}

  private async call(method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> {
    let response;
    try {
      response = await this.http({
        url: path.startsWith("https://") ? path : graphUrl(path),
        method,
        headers: {
          authorization: `Bearer ${this.token}`,
          accept: "application/json",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (error) {
      throw new MetaError(`Could not reach Meta: ${redact((error as Error).message)}`, true);
    }
    if (response.status < 200 || response.status >= 300) throw failure(response.status, response.body);
    try {
      return JSON.parse(response.body) as unknown;
    } catch {
      throw new MetaError("Meta returned a response that is not JSON", false);
    }
  }

  async get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const parsed = schema.safeParse(await this.call("GET", path));
    if (!parsed.success) throw new MetaError(`Unexpected response from Meta for ${path.split("?")[0]}`, false);
    return parsed.data;
  }

  async post<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
    const parsed = schema.safeParse(await this.call("POST", path, body));
    if (!parsed.success) throw new MetaError(`Unexpected response from Meta for ${path.split("?")[0]}`, false);
    return parsed.data;
  }

  /** Follows `paging.next` up to `maxPages`, collecting `data`. */
  async all<T>(path: string, item: z.ZodType<T>, maxPages = 20): Promise<T[]> {
    const page = z.object({ data: z.array(item), paging: z.object({ next: z.string().optional() }).optional() });
    const out: T[] = [];
    let next: string | undefined = path;
    for (let i = 0; next && i < maxPages; i++) {
      const result: z.infer<typeof page> = await this.get(next, page);
      out.push(...result.data);
      next = result.paging?.next?.startsWith("https://graph.facebook.com/") ? result.paging.next : undefined;
    }
    return out;
  }
}
