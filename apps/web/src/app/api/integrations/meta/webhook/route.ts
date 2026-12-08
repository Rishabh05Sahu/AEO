import { createLogger } from "@acknowleg/core";
import { handleMetaWebhook } from "@acknowleg/domain/meta";
import { getJobQueue } from "@/server/job-queue";

const log = createLogger("meta-webhook");
const MAX_BODY = 1_000_000;

/** Meta's subscription check: echo hub.challenge when the verify token matches. */
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const expected = process.env.META_WEBHOOK_VERIFY_TOKEN?.trim();
  if (params.get("hub.mode") === "subscribe" && expected && params.get("hub.verify_token") === expected)
    return new Response(params.get("hub.challenge") ?? "", { status: 200, headers: { "content-type": "text/plain" } });
  return new Response("Forbidden", { status: 403 });
}

/** META-05 Lead Ads notifications. The signature over the raw body is checked before anything else. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response(null, { status: 413 });
  const result = await handleMetaWebhook(raw, request.headers.get("x-hub-signature-256"), getJobQueue());
  if (result.status === "bad signature") return new Response("Invalid signature", { status: 401 });
  if (result.status === "not configured") return new Response("Not configured", { status: 503 });
  log.info({ queued: "queued" in result ? result.queued : 0 }, "meta webhook");
  return new Response(null, { status: 200 });
}
