import type { PlannedCall, ToolResult } from "@acknowleg/answer-engines";
import { isAppError } from "@acknowleg/core";
import type { TenantContext } from "@acknowleg/tenancy";
import type { AnalystTool } from "./types";
import { promptVisibilityTool, recentChangesTool, searchAnswersTool, visibilityOverviewTool } from "./visibility-tools";
import { competitorPricingTool, contentGapsTool, factIssuesTool, opportunitiesTool, projectsTool } from "./work-tools";

/** The only tools the analyst can use. All are read-only; there is nothing to write, send or delete. */
export const ANALYST_TOOLS: AnalystTool[] = [
  visibilityOverviewTool,
  promptVisibilityTool,
  recentChangesTool,
  searchAnswersTool,
  opportunitiesTool,
  factIssuesTool,
  competitorPricingTool,
  contentGapsTool,
  projectsTool,
] as AnalystTool[];

export const MAX_CALLS_PER_ROUND = 6;

export interface ExecutedResult extends ToolResult {
  args: Record<string, string>;
  link: string | null;
}

/**
 * Executes planned calls as the asking member on the conversation's brand. Unknown tools,
 * invalid arguments, duplicates and calls over the cap are skipped and counted; a tool the member
 * may not use returns that fact instead of data.
 */
export async function executeCalls(
  ctx: TenantContext,
  brandId: string,
  calls: PlannedCall[],
  previous: ExecutedResult[],
): Promise<{
  results: ExecutedResult[];
  skipped: { unknownTool: number; invalidArgs: number; duplicate: number; overCap: number };
}> {
  const skipped = { unknownTool: 0, invalidArgs: 0, duplicate: 0, overCap: 0 };
  const seen = new Set(previous.map((r) => `${r.tool}|${JSON.stringify(r.args)}`));
  const results: ExecutedResult[] = [];
  for (const call of calls) {
    const tool = ANALYST_TOOLS.find((t) => t.spec.name === call.tool);
    if (!tool) {
      skipped.unknownTool += 1;
      continue;
    }
    const raw = Object.fromEntries(call.args.map((a) => [a.name, a.value]));
    const args = tool.args.safeParse(raw);
    if (!args.success) {
      skipped.invalidArgs += 1;
      continue;
    }
    const clean = args.data as Record<string, string>;
    const key = `${tool.spec.name}|${JSON.stringify(clean)}`;
    if (seen.has(key)) {
      skipped.duplicate += 1;
      continue;
    }
    if (results.length >= MAX_CALLS_PER_ROUND) {
      skipped.overCap += 1;
      continue;
    }
    seen.add(key);
    const id = `T${previous.length + results.length + 1}`;
    try {
      const output = await tool.run(ctx, brandId, clean);
      results.push({ id, tool: tool.spec.name, args: clean, facts: output.facts, link: output.link });
    } catch (error) {
      if (!isAppError(error) || (error.code !== "FORBIDDEN" && error.code !== "NOT_FOUND")) throw error;
      results.push({ id, tool: tool.spec.name, args: clean, facts: [`Not available: ${error.message}.`], link: null });
    }
  }
  return { results, skipped };
}
