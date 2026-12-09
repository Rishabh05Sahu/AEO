/**
 * A12: Slack incoming-webhook messages for alerts. Slack renders `text` with mrkdwn; characters
 * that have meaning there are escaped so a lead's message or a page title cannot inject links or
 * mentions (e.g. <!channel>).
 */
export const WEBHOOK_FORMATS = ["statwide", "slack"] as const;
export type WebhookFormat = (typeof WEBHOOK_FORMATS)[number];

/** Slack's documented escapes for &, < and >. */
export function slackEscape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** True for Slack incoming-webhook URLs (https://hooks.slack.com/...). */
export function isSlackWebhookUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "hooks.slack.com" && u.pathname.startsWith("/");
  } catch {
    return false;
  }
}

interface EventPayload {
  type?: unknown;
  data?: { title?: unknown; body?: unknown; url?: unknown } | null;
}

/** The Slack message body for one stored event payload. */
export function slackMessage(payload: unknown): { text: string } {
  const p = (payload ?? {}) as EventPayload;
  const title =
    typeof p.data?.title === "string" ? p.data.title : typeof p.type === "string" ? p.type : "Statwide alert";
  const body = typeof p.data?.body === "string" ? p.data.body : "";
  const url = typeof p.data?.url === "string" && p.data.url.startsWith("https://") ? p.data.url : null;
  const lines = [`*${slackEscape(title).slice(0, 300)}*`];
  if (body) lines.push(slackEscape(body).slice(0, 2500));
  if (url) lines.push(`<${url.replace(/[<>|]/g, "")}|Open in Statwide>`);
  return { text: lines.join("\n") };
}
