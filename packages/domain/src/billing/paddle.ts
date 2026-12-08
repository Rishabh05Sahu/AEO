import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { CmsHttp } from "../content/cms/cms-http";

/**
 * Minimal Paddle Billing client (JSON over HTTPS, Bearer API key). Paddle is the merchant of record:
 * it sells to the customer, handles worldwide sales tax/VAT and pays the platform out.
 * Sandbox keys (pdl_sdbx_…) talk to sandbox-api.paddle.com; live keys to api.paddle.com.
 */
export interface PaddleConfig {
  apiKey: string;
  /** Public client-side token for Paddle.js (test_… / live_…). */
  clientToken: string | null;
  webhookSecret: string | null;
  sandbox: boolean;
}

export class PaddleError extends Error {
  override readonly name = "PaddleError";
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null = null,
    readonly detail: string | null = null,
  ) {
    super(message);
  }
}

export function paddleConfig(env = process.env): PaddleConfig | null {
  const apiKey = env.PADDLE_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    apiKey,
    clientToken: env.PADDLE_CLIENT_TOKEN?.trim() || null,
    webhookSecret: env.PADDLE_WEBHOOK_SECRET?.trim() || null,
    sandbox: !apiKey.startsWith("pdl_live_"),
  };
}

export const paddleApiBase = (config: PaddleConfig) =>
  config.sandbox ? "https://sandbox-api.paddle.com" : "https://api.paddle.com";

const errorSchema = z.object({ error: z.object({ code: z.string(), detail: z.string() }) });

export async function paddleRequest<T>(
  http: CmsHttp,
  config: PaddleConfig,
  method: "GET" | "POST",
  path: string,
  body: Record<string, unknown> | null,
  schema: z.ZodType<T>,
): Promise<T> {
  const response = await http({
    url: `${paddleApiBase(config)}${path}`,
    method,
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      "content-type": "application/json",
      accept: "application/json",
      "paddle-version": "1",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let json: unknown = null;
  try {
    json = JSON.parse(response.body);
  } catch {
    // Reported below.
  }
  if (response.status < 200 || response.status >= 300) {
    const error = errorSchema.safeParse(json);
    throw new PaddleError(
      `Paddle: ${error.success ? error.data.error.detail : `HTTP ${response.status}`}`,
      response.status,
      error.success ? error.data.error.code : null,
      error.success ? error.data.error.detail : null,
    );
  }
  const parsed = z.object({ data: schema }).safeParse(json);
  if (!parsed.success)
    throw new PaddleError(`Unexpected response from Paddle for ${path.split("?")[0]}`, response.status);
  return parsed.data.data;
}

/**
 * Verifies `Paddle-Signature: ts=<unix>;h1=<hex>`: HMAC-SHA256 of "<ts>:<raw body>" with the
 * notification destination's secret. Paddle's SDKs allow 5 seconds of clock skew; this allows
 * 5 minutes to tolerate retries and clock drift, and events are deduplicated by id anyway.
 */
export function verifyPaddleSignature(
  rawBody: string,
  header: string | null,
  secret: string,
  now = Date.now(),
): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(";").map((p) => p.split("=", 2) as [string, string]));
  const ts = Number(parts.ts);
  if (!Number.isInteger(ts) || !parts.h1 || Math.abs(now / 1000 - ts) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${ts}:${rawBody}`).digest();
  const given = Buffer.from(parts.h1, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
