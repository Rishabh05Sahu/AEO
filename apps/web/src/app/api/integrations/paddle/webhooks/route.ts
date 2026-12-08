import { createLogger } from "@acknowleg/core";
import { handlePaddleEvent, paddleConfig, verifyPaddleSignature } from "@acknowleg/domain/billing";

const log = createLogger("paddle-webhook");

/**
 * BIL-02: Paddle notifications (subscription.*). The Paddle-Signature header is verified over the
 * raw body with PADDLE_WEBHOOK_SECRET before anything is parsed; unsigned requests get 400.
 * Paddle retries unless it gets a 200 within five seconds, so the handler is quick and idempotent.
 */
export async function POST(request: Request) {
  const config = paddleConfig();
  const body = await request.text();
  if (
    !config?.webhookSecret ||
    !verifyPaddleSignature(body, request.headers.get("paddle-signature"), config.webhookSecret)
  ) {
    return new Response("Invalid signature", { status: 400 });
  }
  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  const result = await handlePaddleEvent(event);
  if (result.reason === "customer mismatch") log.warn({ result }, "paddle event ignored");
  return Response.json({ received: true, ...result });
}
