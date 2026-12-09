import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createLogger } from "@statwide/core";
import nodemailer, { type Transporter } from "nodemailer";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Where replies go, e.g. the brand's sales inbox (C2.2). */
  replyTo?: string;
  /** Sender name shown instead of the product's; the address stays EMAIL_FROM's. */
  fromName?: string;
}

/** Delivers one message. Production uses SMTP; tests install an in-memory transport. */
export type EmailTransport = (message: EmailMessage & { from: string }) => Promise<void>;

export class EmailNotConfiguredError extends Error {
  constructor() {
    super("Email delivery is not configured (SMTP_URL and EMAIL_FROM)");
    this.name = "EmailNotConfiguredError";
  }
}

const log = createLogger("email");
let override: EmailTransport | undefined;
let smtp: { url: string; transporter: Transporter } | undefined;

export function setEmailTransportOverride(transport: EmailTransport | undefined): void {
  override = transport;
}

/** SMTP_URL works with any provider, e.g. smtps://user:pass@smtp.resend.com:465. */
export function emailConfig(): { configured: boolean; from: string } {
  const url = process.env.SMTP_URL?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  return {
    configured: Boolean(override) || Boolean(url && from),
    from: from || "Statwide <no-reply@localhost>",
  };
}

function smtpTransport(url: string): Transporter {
  if (smtp?.url !== url) smtp = { url, transporter: nodemailer.createTransport(url) };
  return smtp.transporter;
}

/**
 * Sends one transactional email and reports whether it was really delivered.
 * Without configuration, development logs the message (so links can be followed locally);
 * production refuses, because a silently dropped reset or verification email locks people out.
 */
/** EMAIL_FROM's address under another display name; quotes, brackets and line breaks removed. */
export function fromWithName(from: string, name: string | undefined): string {
  const clean = name
    ?.replace(/["<>\\\r\n]/g, "")
    .trim()
    .slice(0, 80);
  if (!clean) return from;
  const address = /<([^>]+)>/.exec(from)?.[1] ?? from.trim();
  return `"${clean}" <${address}>`;
}

export async function sendEmail(input: EmailMessage): Promise<{ delivered: boolean }> {
  const { fromName, ...message } = input;
  const from = fromWithName(emailConfig().from, fromName);
  if (override) {
    await override({ ...message, from });
    return { delivered: true };
  }
  const url = process.env.SMTP_URL?.trim();
  const outbox = process.env.EMAIL_OUTBOX_DIR?.trim();
  if (!url && outbox) {
    // Automated tests only: each message becomes a JSON file the test reads back.
    await mkdir(outbox, { recursive: true });
    const file = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`;
    await writeFile(join(outbox, file), JSON.stringify({ ...message, from }));
    return { delivered: true };
  }
  if (!url || !process.env.EMAIL_FROM?.trim()) {
    if (process.env.NODE_ENV === "production") throw new EmailNotConfiguredError();
    log.warn(
      { to: message.to, subject: message.subject, body: message.text },
      "email not configured: logged instead of sent (development only)",
    );
    return { delivered: false };
  }
  await smtpTransport(url).sendMail({ from, ...message });
  log.info({ subject: message.subject }, "email sent");
  return { delivered: true };
}
