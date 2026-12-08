/**
 * Robots Exclusion Protocol evaluation (RFC 9309). Pure functions: no I/O.
 * Answers "do this file's directives allow agent X to fetch path Y?" — nothing more.
 */

interface Rule {
  allow: boolean;
  pattern: string;
}

interface Group {
  agents: string[];
  rules: Rule[];
}

export type RobotsGroupMatch = "specific" | "wildcard" | "none";

export interface RobotsDecision {
  allowed: boolean;
  matchedGroup: RobotsGroupMatch;
  /** The winning directive, e.g. "Disallow: /", or null when no rule applied. */
  rule: string | null;
}

const WILDCARD_AGENT = "*";

export function parseRobots(text: string): Group[] {
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current || (key !== "allow" && key !== "disallow")) continue;
    // An empty Disallow means "no restriction" and contributes no rule.
    if (value === "") continue;
    current.rules.push({ allow: key === "allow", pattern: value });
  }
  return groups;
}

export function evaluateRobots(groups: Group[], agentToken: string, path: string): RobotsDecision {
  const token = agentToken.toLowerCase();
  let matchedGroup: RobotsGroupMatch = "specific";
  let applicable = groups.filter((group) => group.agents.includes(token));
  if (applicable.length === 0) {
    matchedGroup = "wildcard";
    applicable = groups.filter((group) => group.agents.includes(WILDCARD_AGENT));
  }
  if (applicable.length === 0) return { allowed: true, matchedGroup: "none", rule: null };

  // Most specific (longest) matching pattern wins; on a tie, Allow wins (RFC 9309 §2.2.2).
  let best: Rule | null = null;
  for (const rule of applicable.flatMap((group) => group.rules)) {
    if (!matchesPath(rule.pattern, path)) continue;
    const longer = !best || rule.pattern.length > best.pattern.length;
    const tieAllow = best && rule.pattern.length === best.pattern.length && rule.allow && !best.allow;
    if (longer || tieAllow) best = rule;
  }
  if (!best) return { allowed: true, matchedGroup, rule: null };
  return { allowed: best.allow, matchedGroup, rule: `${best.allow ? "Allow" : "Disallow"}: ${best.pattern}` };
}

function matchesPath(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${regex}${anchored ? "$" : ""}`).test(path);
}
