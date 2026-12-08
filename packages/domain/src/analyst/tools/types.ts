import type { AnalystToolSpec } from "@acknowleg/answer-engines";
import type { TenantContext } from "@acknowleg/tenancy";
import type { z } from "zod";

export interface ToolOutput {
  /** Sentences written by code from stored data; quoted third-party text is marked as a quote. */
  facts: string[];
  /** Where the numbers can be inspected, relative to the organization. */
  link: string | null;
  /** How many items were found (answers, prompts, issues…); workflow conditions compare it. */
  count?: number;
}

/**
 * A read-only tool. It runs as the asking member (their permissions apply) on the brand of the
 * conversation, which the model cannot choose.
 */
export interface AnalystTool<S extends z.ZodType = z.ZodType> {
  spec: AnalystToolSpec;
  args: S;
  run(ctx: TenantContext, brandId: string, args: z.output<S>): Promise<ToolOutput>;
}

export const pct = (rate: number) => `${Math.round(rate * 100)}%`;
export const day = (date: Date) => date.toISOString().slice(0, 10);
/** Third-party text (AI answers, pages) is quoted, shortened and stripped of line breaks. */
export const quote = (text: string, max = 300) => `“${text.replace(/\s+/g, " ").trim().slice(0, max)}”`;
