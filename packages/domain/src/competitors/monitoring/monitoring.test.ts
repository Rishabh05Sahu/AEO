import { describe, expect, it } from "vitest";
import { diffLines } from "./diff-lines";
import { decodeEntities, htmlToText } from "./page-text";

describe("htmlToText", () => {
  it("keeps readable blocks and drops scripts, styles, navigation, footer and comments", () => {
    const html = `<!doctype html><html><head><title>Pricing &amp; plans</title><style>.a{}</style></head>
      <body><nav><a href="/">Home</a></nav>
      <main><h1>Simple   pricing</h1><!-- hidden --><div class="plan"><h2>Pro</h2><p>$49<span>/month</span></p>
      <ul><li>Unlimited events</li><li>SSO&nbsp;included</li></ul></div>
      <script>window.x = "Free forever";</script></main>
      <footer>© 2026 Rival</footer></body></html>`;
    expect(htmlToText(html)).toEqual({
      title: "Pricing & plans",
      lines: ["Simple pricing", "Pro", "$49 /month", "Unlimited events", "SSO included"],
    });
  });

  it("decodes numeric and named entities and leaves unknown ones", () => {
    expect(decodeEntities("&#8364;10 &#x2014; &euro;5 &bogus;")).toBe("€10 — €5 &bogus;");
  });
});

describe("diffLines", () => {
  it("reports added and removed lines with multiplicity, ignoring reordering", () => {
    const before = ["Pro", "$49 /month", "Unlimited events", "Support", "Support"];
    const after = ["Unlimited events", "Pro", "$59 /month", "Support", "SAML SSO"];
    expect(diffLines(before, after)).toEqual({ added: ["$59 /month", "SAML SSO"], removed: ["$49 /month", "Support"] });
  });

  it("finds nothing when only the order changed", () => {
    expect(diffLines(["a", "b"], ["b", "a"])).toEqual({ added: [], removed: [] });
  });
});
