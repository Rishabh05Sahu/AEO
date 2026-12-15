import type { EmailMessage } from "./mailer";

const PRODUCT = () => process.env.APP_NAME?.trim() || "Statwide";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** One plain layout: a greeting, a paragraph, one button, and the raw link for clients without HTML. */
function message(to: string, subject: string, lines: string[], action: { label: string; url: string }, note: string) {
  const text = [...lines, "", `${action.label}: ${action.url}`, "", note].join("\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#111;max-width:560px;margin:24px auto;line-height:1.5">
${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("\n")}
<p><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#111;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${escapeHtml(action.label)}</a></p>
<p style="font-size:13px;color:#555">If the button does not work, open this link:<br>${escapeHtml(action.url)}</p>
<p style="font-size:13px;color:#555">${escapeHtml(note)}</p>
</body></html>`;
  return { to, subject, text, html } satisfies EmailMessage;
}

export function passwordResetEmail(to: string, name: string, url: string): EmailMessage {
  return message(
    to,
    `Reset your ${PRODUCT()} password`,
    [`Hi ${name},`, "Someone asked to reset the password for this account. The link works for one hour."],
    { label: "Choose a new password", url },
    "If you did not ask for this, ignore this email; your password stays the same.",
  );
}

export function verifyEmailMessage(to: string, name: string, url: string): EmailMessage {
  return message(
    to,
    `Confirm your email for ${PRODUCT()}`,
    [`Hi ${name},`, `Confirm that this is your email address to finish setting up your ${PRODUCT()} account.`],
    { label: "Confirm email", url },
    "If you did not create an account, ignore this email.",
  );
}

export function invitationEmail(
  to: string,
  input: { organizationName: string; inviterName: string; role: string; url: string },
): EmailMessage {
  return message(
    to,
    `${input.inviterName} invited you to ${input.organizationName} on ${PRODUCT()}`,
    [
      "Hi,",
      `${input.inviterName} invited you to join ${input.organizationName} on ${PRODUCT()} as ${input.role}.`,
      "The invitation expires in 7 days.",
    ],
    { label: "Accept invitation", url: input.url },
    "If you were not expecting this, ignore this email.",
  );
}

export function leadAlertEmail(
  to: string,
  input: {
    brandName: string;
    headline: string;
    lead: { email: string; name: string | null; phone: string | null; company: string | null; message: string | null };
    source: string;
    page: string;
    url: string;
  },
): EmailMessage {
  const { lead } = input;
  const lines = [
    `${input.headline} for ${input.brandName}.`,
    `Email: ${lead.email}`,
    ...(lead.name ? [`Name: ${lead.name}`] : []),
    ...(lead.phone ? [`Phone: ${lead.phone}`] : []),
    ...(lead.company ? [`Company: ${lead.company}`] : []),
    ...(lead.message ? [`Message: ${lead.message.slice(0, 1000)}`] : []),
    `Source: ${input.source}`,
    `Page: ${input.page}`,
  ];
  return message(
    to,
    `${input.headline}: ${lead.name ?? lead.email}`,
    lines,
    { label: "Open leads", url: input.url },
    "You get this email because lead alerts are on in your alert preferences.",
  );
}

export interface WeeklyBrandSummary {
  name: string;
  /** Share of collected AI answers that mention the brand, 0..1, or null without answers. */
  mentionRate: number | null;
  answers: number;
  visits: number;
  leads: number;
  orders: number;
  /** Pre-formatted, e.g. "INR 63,000.00" or "none". */
  revenue: string;
}

/** A16: Monday summary of the last 7 days, one block per brand. */
export function weeklyReportEmail(
  to: string,
  input: { organizationName: string; brands: WeeklyBrandSummary[]; url: string },
): EmailMessage {
  const pct = (v: number | null) => `${Math.round((v ?? 0) * 100)}%`;
  const lines = [
    `Your ${PRODUCT()} weekly report for ${input.organizationName} (last 7 days).`,
    ...input.brands.flatMap((b) => [
      b.answers > 0
        ? `${b.name}: mentioned in ${pct(b.mentionRate)} of ${b.answers} AI answers.`
        : `${b.name}: no AI answers collected this week (run monitoring or turn on automatic monitoring).`,
      `From AI assistants: ${b.visits} visits, ${b.leads} leads, ${b.orders} orders, revenue ${b.revenue}.`,
    ]),
    "Visibility is measured from the AI answers we collected; visits, leads and orders on your site and store.",
  ];
  return message(
    to,
    `${PRODUCT()} weekly report: ${input.organizationName}`,
    lines,
    { label: "Open the conversion view", url: input.url },
    "You get this email because weekly reports are on in your alert preferences.",
  );
}

/**
 * C2.2: the brand's own follow-up to a new website lead. The brand writes subject and body;
 * `{first_name}` is the only placeholder and is filled from a sanitized name (letters only), so
 * a form cannot put links or text of its choosing into the email.
 */
export function leadFollowUpEmail(
  to: string,
  input: {
    brandName: string;
    subject: string;
    body: string;
    firstName: string | null;
    site: string;
    bookingUrl: string | null;
    replyTo: string | null;
  },
): EmailMessage {
  const fill = (s: string, fallback: string) => s.replaceAll("{first_name}", input.firstName ?? fallback).trim();
  const paragraphs = fill(input.body, "there")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const note = `You get this email because this address was entered in a form on ${input.site}. If that was not you, ignore it; you will not get more automatic emails.`;
  const booking = input.bookingUrl ? { label: "Book a meeting", url: input.bookingUrl } : null;
  const text = [...paragraphs, ...(booking ? [`${booking.label}: ${booking.url}`] : []), "", note].join("\n\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#111;max-width:560px;margin:24px auto;line-height:1.5">
${paragraphs.map((p) => `<p>${escapeHtml(p).replaceAll("\n", "<br>")}</p>`).join("\n")}
${booking ? `<p><a href="${escapeHtml(booking.url)}" style="display:inline-block;background:#111;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${escapeHtml(booking.label)}</a></p>` : ""}
<p style="font-size:13px;color:#555">${escapeHtml(note)}</p>
</body></html>`;
  return {
    to,
    subject: fill(input.subject, "").replace(/\s+/g, " ").slice(0, 200),
    text,
    html,
    fromName: input.brandName,
    ...(input.replyTo ? { replyTo: input.replyTo } : {}),
  };
}

/**
 * A16: a scheduled client report, white-label: sent under the agency's report name with the
 * agency's address as reply-to, never naming the product. Only headline figures are in the email;
 * the link opens the full branded report (printable as PDF).
 */
export function clientReportEmail(
  to: string,
  input: {
    agencyName: string;
    brandName: string;
    days: number;
    answers: number;
    mentionRate: number | null;
    shareOfVoice: number | null;
    results: { visits: number; leads: number; orders: number; revenue: string } | null;
    url: string;
    replyTo: string | null;
  },
): EmailMessage {
  const pct = (v: number | null) => `${Math.round((v ?? 0) * 100)}%`;
  const lines = [
    `${input.brandName}: AI visibility report for the last ${input.days} days, prepared by ${input.agencyName}.`,
    input.answers > 0
      ? `Mentioned in ${pct(input.mentionRate)} of ${input.answers} AI answers, with a ${pct(input.shareOfVoice)} share of voice.`
      : "No AI answers were collected in this period.",
    ...(input.results
      ? [
          `From AI assistants: ${input.results.visits} visits, ${input.results.leads} leads, ${input.results.orders} orders, revenue ${input.results.revenue}.`,
        ]
      : []),
    "The full report shows each AI assistant, competitors and the sources AI cites. Use your browser's Print › Save as PDF to keep a copy.",
  ];
  return {
    ...message(
      to,
      `${input.brandName}: AI visibility report (${input.agencyName})`.slice(0, 200),
      lines,
      { label: "Open the full report", url: input.url },
      `You get this email because ${input.agencyName} added this address to the report's recipients. Reply to ask them to stop.`,
    ),
    fromName: input.agencyName,
    ...(input.replyTo ? { replyTo: input.replyTo } : {}),
  };
}
