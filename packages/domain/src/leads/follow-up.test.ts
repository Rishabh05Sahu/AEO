import { describe, expect, it } from "vitest";
import { fromWithName } from "../email/mailer";
import { leadFollowUpEmail } from "../email/templates";
import { followUpFirstName } from "./follow-up";

describe("follow-up email (C2.2)", () => {
  it("keeps only a plain first name", () => {
    expect(followUpFirstName("Priya Sharma")).toBe("Priya");
    expect(followUpFirstName("  José ")).toBe("José");
    expect(followUpFirstName("O'Neil-Smith")).toBe("O'Neil-Smith");
    expect(followUpFirstName("http://spam.example")).toBeNull();
    expect(followUpFirstName("<b>Hi</b>")).toBeNull();
    expect(followUpFirstName("A".repeat(31))).toBeNull();
    expect(followUpFirstName(null)).toBeNull();
  });

  it("sends from the brand name with EMAIL_FROM's address, without header injection", () => {
    expect(fromWithName("Statwide <no-reply@statwide.com>", 'Acme "Co"\r\nBcc: x')).toBe(
      '"Acme CoBcc: x" <no-reply@statwide.com>',
    );
    expect(fromWithName("no-reply@statwide.com", "Acme")).toBe('"Acme" <no-reply@statwide.com>');
    expect(fromWithName("Statwide <a@b.c>", undefined)).toBe("Statwide <a@b.c>");
  });

  it("escapes the brand's text in HTML and fills the name", () => {
    const m = leadFollowUpEmail("v@x.test", {
      brandName: "Acme",
      subject: "Hi {first_name}",
      body: "Hello {first_name} <script>\n\nBye",
      firstName: null,
      site: "acme.com",
      bookingUrl: null,
      replyTo: null,
    });
    expect(m.subject).toBe("Hi");
    expect(m.html).toContain("Hello there &lt;script&gt;");
    expect(m.html).not.toContain("Book a meeting");
    expect(m).not.toHaveProperty("replyTo");
  });
});
