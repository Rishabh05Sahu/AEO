import { safeFetch } from "@acknowleg/http";
import { getCmsHttpOverride, type CmsHttp } from "./cms-http";

/**
 * Origins exempt from the SSRF address policy, for a local test CMS (e.g. WordPress in Docker on
 * http://localhost:8088). Read from CMS_DEV_ALLOWED_ORIGINS and ignored in production.
 */
export function devAllowedOrigins(env = process.env): string[] {
  if (env.NODE_ENV === "production") return [];
  return (env.CMS_DEV_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => new URL(origin).origin);
}

const transport: CmsHttp = async (request) => {
  const result = await safeFetch(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.body,
    timeoutMs: 20_000,
    maxBytes: 2_000_000,
    maxRedirects: 2,
    userAgent: "Acknowleg/0.1 (+content-publishing)",
    allowPrivateOrigins: devAllowedOrigins(),
  });
  return { status: result.status, body: Buffer.from(result.body).toString("utf8") };
};

/** Worker-only: the CMS transport (the test override when set). */
export const cmsHttp = (): CmsHttp => getCmsHttpOverride() ?? transport;
