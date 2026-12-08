import type { EmailMessage } from "./mailer";

const PRODUCT = () => process.env.APP_NAME?.trim() || "Acknowleg";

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
