/** FCT-011 issue priority, a documented formula (no model involved). */
export type Severity = "high" | "medium" | "low";

const BASE: Record<string, Severity> = {
  pricing: "high",
  certification: "high",
  feature: "medium",
  integration: "medium",
  company: "medium",
  performance: "medium",
  comparison: "medium",
  other: "low",
};

/** Answers repeating the same wrong statement before it is raised one level. */
export const REPEAT_THRESHOLD = 3;

/** Severity by claim type, raised one level once the statement appears in REPEAT_THRESHOLD answers. */
export function severityFor(claimType: string, occurrences: number): Severity {
  const base = BASE[claimType] ?? "low";
  if (occurrences < REPEAT_THRESHOLD) return base;
  return base === "low" ? "medium" : "high";
}

/** "Acme Pro costs  $59 / month." and "acme pro costs $59 / month" are the same statement. */
export const excerptKey = (excerpt: string) =>
  excerpt
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[.!?]+$/, "")
    .trim();

export const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
