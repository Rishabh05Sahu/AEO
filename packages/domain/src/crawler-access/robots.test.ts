import { describe, expect, it } from "vitest";
import { evaluateRobots, parseRobots } from "./robots";

const ROBOTS = `
# Example
User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
User-agent: PerplexityBot
Disallow: /private/
Allow: /private/press$

User-agent: *
Disallow: /admin
Allow: /admin/public
Disallow:
`;

const groups = parseRobots(ROBOTS);

describe("evaluateRobots", () => {
  it("applies a specific group that blocks everything", () => {
    expect(evaluateRobots(groups, "GPTBot", "/")).toEqual({
      allowed: false,
      matchedGroup: "specific",
      rule: "Disallow: /",
    });
  });

  it("matches agent tokens case-insensitively and shares groups across agents", () => {
    expect(evaluateRobots(groups, "perplexitybot", "/private/x").allowed).toBe(false);
    expect(evaluateRobots(groups, "ClaudeBot", "/pricing").allowed).toBe(true);
  });

  it("honours end anchors and longest-match precedence", () => {
    expect(evaluateRobots(groups, "ClaudeBot", "/private/press").allowed).toBe(true);
    expect(evaluateRobots(groups, "ClaudeBot", "/private/press/2024").allowed).toBe(false);
    expect(evaluateRobots(groups, "SomeBot", "/admin/public/page").allowed).toBe(true);
    expect(evaluateRobots(groups, "SomeBot", "/admin/secret").allowed).toBe(false);
  });

  it("falls back to the wildcard group, ignoring empty Disallow", () => {
    expect(evaluateRobots(groups, "CCBot", "/")).toEqual({ allowed: true, matchedGroup: "wildcard", rule: null });
  });

  it("allows everything when no group applies", () => {
    expect(evaluateRobots(parseRobots("User-agent: OnlyBot\nDisallow: /"), "GPTBot", "/")).toEqual({
      allowed: true,
      matchedGroup: "none",
      rule: null,
    });
  });

  it("supports * wildcards and prefers Allow on equal length", () => {
    const wildcard = parseRobots("User-agent: *\nDisallow: /*.pdf$\nAllow: /a\nDisallow: /a");
    expect(evaluateRobots(wildcard, "Bot", "/docs/file.pdf").allowed).toBe(false);
    expect(evaluateRobots(wildcard, "Bot", "/docs/file.pdf?x=1").allowed).toBe(true);
    expect(evaluateRobots(wildcard, "Bot", "/a").allowed).toBe(true);
  });
});
