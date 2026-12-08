/**
 * Rules catalog-health-v1 (SHP feed health and listing optimization): what in a product listing
 * makes it hard for AI assistants to find, quote or link it, each with the fix.
 */
export const HEALTH_RULES_VERSION = "catalog-health-v1";

export type Severity = "high" | "medium" | "low";

export interface HealthIssue {
  code: string;
  severity: Severity;
  problem: string;
  fix: string;
}

export interface HealthInput {
  title: string;
  status: string;
  url: string | null;
  description: string;
  priceMin: number | null;
  /** Answers in the period that stated a different price for this product. */
  priceMismatches: number;
}

export const MIN_DESCRIPTION = 120;

export function productHealth(p: HealthInput): HealthIssue[] {
  if (p.status !== "active") return [];
  const issues: HealthIssue[] = [];
  if (p.priceMismatches > 0) {
    issues.push({
      code: "price_mismatch",
      severity: "high",
      problem: `${p.priceMismatches} AI answer${p.priceMismatches === 1 ? "" : "s"} stated a different price`,
      fix: "Show the current price on the product page and in structured data; check older pages and listings that may still show the old price",
    });
  }
  if (!p.url) {
    issues.push({
      code: "not_published",
      severity: "high",
      problem: "Not published to the online store, so assistants cannot link to it",
      fix: "Make the product available on the Online Store sales channel",
    });
  }
  if (p.priceMin === null) {
    issues.push({
      code: "no_price",
      severity: "high",
      problem: "No price",
      fix: "Set a price on at least one variant",
    });
  }
  const text = p.description.replace(/\s+/g, " ").trim();
  if (text.length === 0) {
    issues.push({
      code: "no_description",
      severity: "high",
      problem: "No description for assistants to quote",
      fix: "Describe what it is, who it is for, materials or specs, sizes and what makes it different",
    });
  } else if (text.length < MIN_DESCRIPTION) {
    issues.push({
      code: "thin_description",
      severity: "medium",
      problem: `Description is ${text.length} characters`,
      fix: `Expand it past ${MIN_DESCRIPTION} characters with concrete facts (specs, use cases, comparisons) assistants can cite`,
    });
  }
  const words = p.title.trim().split(/\s+/).length;
  if (words < 3) {
    issues.push({
      code: "generic_title",
      severity: "medium",
      problem:
        words < 2
          ? "One-word title; too generic to be recognised in answers"
          : "Two-word title; recognised in answers only when your brand is named too",
      fix: "Name the product type and a distinguishing attribute (e.g. brand, model, material)",
    });
  } else if (p.title.length > 150) {
    issues.push({
      code: "long_title",
      severity: "low",
      problem: "Title over 150 characters",
      fix: "Shorten it to the product name and one key attribute",
    });
  }
  return issues;
}
