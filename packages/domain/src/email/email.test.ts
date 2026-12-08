import { afterEach, describe, expect, it } from "vitest";
import { sendEmail, setEmailTransportOverride } from "./mailer";
import { invitationEmail, passwordResetEmail } from "./templates";

afterEach(() => setEmailTransportOverride(undefined));

describe("email", () => {
  it("escapes user-controlled text in HTML and keeps the raw link in the text part", () => {
    const message = invitationEmail("a@b.test", {
      organizationName: "<script>x</script> Co",
      inviterName: 'Eve "the" <b>',
      role: "admin",
      url: "https://app.example.test/invite/abc?x=1&y=2",
    });
    expect(message.html).not.toContain("<script>");
    expect(message.html).toContain("&lt;script&gt;x&lt;/script&gt; Co");
    expect(message.html).toContain("x=1&amp;y=2");
    expect(message.text).toContain("https://app.example.test/invite/abc?x=1&y=2");
  });

  it("delivers through the installed transport with the configured sender", async () => {
    const sent: { to: string; from: string; subject: string }[] = [];
    setEmailTransportOverride((m) => {
      sent.push(m);
      return Promise.resolve();
    });
    process.env.EMAIL_FROM = "Acme <no-reply@acme.test>";
    expect(await sendEmail(passwordResetEmail("u@acme.test", "U", "https://x.test/r"))).toEqual({ delivered: true });
    delete process.env.EMAIL_FROM;
    expect(sent).toMatchObject([{ to: "u@acme.test", from: "Acme <no-reply@acme.test>" }]);
    expect(sent[0]?.subject).toMatch(/Reset your/);
  });

  it("reports an undelivered message instead of pretending, outside production", async () => {
    delete process.env.SMTP_URL;
    delete process.env.EMAIL_OUTBOX_DIR;
    expect(await sendEmail(passwordResetEmail("u@acme.test", "U", "https://x.test/r"))).toEqual({ delivered: false });
  });
});
