import type { JobQueue } from "@acknowleg/jobs";
import type { TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { listBrands } from "../brands/brand.service";
import { createPrompt, listPrompts } from "../prompts/prompt.service";
import { getRevenue } from "../revenue/revenue-query.service";
import { getShopping } from "../shopping/shopping-query.service";
import { getVisibilityOverview, requestPromptRuns } from "../visibility/visibility.service";

/**
 * API-08 MCP tools. Each is a thin wrapper over the domain service the app uses, called with the
 * API key's tenant context, so tenancy, permissions and scopes are enforced in one place.
 */
export interface McpDeps {
  queue: JobQueue;
}

interface Tool<S extends z.ZodType> {
  name: string;
  title: string;
  description: string;
  input: S;
  readOnly: boolean;
  run: (ctx: TenantContext, input: z.output<S>, deps: McpDeps) => Promise<unknown>;
}

const tool = <S extends z.ZodType>(t: Tool<S>) => t;
const brandId = z.string().describe("Brand id (from list_brands)");

export const MCP_TOOLS = [
  tool({
    name: "list_brands",
    title: "List brands",
    description: "Brands tracked in this organization, with their ids and domains.",
    input: z.object({}),
    readOnly: true,
    run: (ctx) => listBrands(ctx),
  }),
  tool({
    name: "get_visibility",
    title: "Brand visibility in AI answers",
    description:
      "How often AI assistants mention the brand versus competitors, by prompt and engine, over the last 7, 30 or 90 days. Measured from collected answers; engines differ in how answers are collected.",
    input: z.object({ brandId, days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30) }),
    readOnly: true,
    run: (ctx, i) => getVisibilityOverview(ctx, i.brandId, i.days),
  }),
  tool({
    name: "list_prompts",
    title: "List tracked prompts",
    description: "The buyer questions tracked for a brand.",
    input: z.object({ brandId }),
    readOnly: true,
    run: (ctx, i) => listPrompts(ctx, i.brandId),
  }),
  tool({
    name: "add_prompt",
    title: "Track a new prompt",
    description:
      "Adds a buyer question to track for a brand. It is answered by every configured engine from the next run.",
    input: z.object({ brandId, text: z.string().min(5).max(500), country: z.string().length(2).default("US") }),
    readOnly: false,
    run: (ctx, i) => createPrompt(ctx, i.brandId, { text: i.text, country: i.country }),
  }),
  tool({
    name: "run_monitoring",
    title: "Run monitoring now",
    description:
      "Queues every active prompt of the brand on every configured engine (uses the plan's answer-engine calls).",
    input: z.object({ brandId }),
    readOnly: false,
    run: (ctx, i, deps) => requestPromptRuns(ctx, deps.queue, i.brandId),
  }),
  tool({
    name: "get_shopping",
    title: "Products in AI answers",
    description:
      "Which catalog products AI answers mention unprompted, whether they link them, price accuracy against the catalog and listing issues (last 30 or 90 days).",
    input: z.object({ brandId, days: z.union([z.literal(30), z.literal(90)]).default(30) }),
    readOnly: true,
    run: (ctx, i) => getShopping(ctx, i.brandId, { days: i.days }),
  }),
  tool({
    name: "get_revenue",
    title: "AI-attributed revenue",
    description:
      "Leads, pipeline and closed revenue attributed to AI assistants, split into direct, assisted and influenced (never added together), for leads created in the last 30, 90 or 365 days.",
    input: z.object({ brandId, days: z.union([z.literal(30), z.literal(90), z.literal(365)]).default(90) }),
    readOnly: true,
    run: async (ctx, i) => {
      const { site, ...data } = await getRevenue(ctx, i.brandId, { days: i.days });
      return { ...data, trackingEnabled: site !== null };
    },
  }),
] as const;
