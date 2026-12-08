import { z } from "zod";
import { ANALYST_TOOLS } from "../analyst/tools/catalog";

/** Hard ceilings; a definition can only ask for less. */
export const CEILINGS = { maxSteps: 50, maxModelCalls: 20, maxMinutes: 60, nodes: 30 } as const;

const id = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, "Node ids are lowercase letters, digits and _");
const next = id.nullable().default(null);
const toolNames = ANALYST_TOOLS.map((t) => t.spec.name) as [string, ...string[]];

/** AGT-51: the node allowlist. There is no shell, HTTP, SQL or secret access node. */
const nodeSchema = z.discriminatedUnion("type", [
  z.object({
    id,
    type: z.literal("tool"),
    tool: z.enum(toolNames, { error: "Unknown tool" }),
    args: z.record(z.string(), z.string()).default({}),
    next,
  }),
  z.object({ id, type: z.literal("detect_opportunities"), next }),
  z.object({ id, type: z.literal("ai_summary"), instruction: z.string().trim().min(3).max(500), next }),
  z.object({
    id,
    type: z.literal("condition"),
    source: id,
    op: z.enum([">", ">=", "==", "<", "<="]),
    value: z.number().int().min(0).max(10_000),
    then: next,
    else: next,
  }),
  z.object({ id, type: z.literal("approval"), title: z.string().trim().min(3).max(150), next }),
  z.object({ id, type: z.literal("notify"), title: z.string().trim().min(3).max(120), next }),
  z.object({ id, type: z.literal("create_project"), name: z.string().trim().min(3).max(150), next }),
  z.object({
    id,
    type: z.literal("publish_content"),
    documentId: z.uuid(),
    connectionId: z.uuid(),
    mode: z.enum(["draft", "publish"]),
    next,
  }),
]);
export type WorkflowNode = z.output<typeof nodeSchema>;

/** Nodes whose effect reaches people or systems outside the platform: an approval must come first. */
export const CUSTOMER_FACING = new Set<WorkflowNode["type"]>(["publish_content"]);
/** Nodes that change something; they are never re-executed automatically after a crash. */
export const SIDE_EFFECTS = new Set<WorkflowNode["type"]>(["notify", "create_project", "publish_content"]);

export const definitionSchema = z.object({
  version: z.literal(1),
  limits: z
    .object({
      maxSteps: z.number().int().min(1).max(CEILINGS.maxSteps).default(20),
      maxModelCalls: z.number().int().min(0).max(CEILINGS.maxModelCalls).default(5),
      maxMinutes: z.number().int().min(1).max(CEILINGS.maxMinutes).default(30),
    })
    .default({ maxSteps: 20, maxModelCalls: 5, maxMinutes: 30 }),
  start: id,
  nodes: z.array(nodeSchema).min(1).max(CEILINGS.nodes),
});
export type WorkflowDefinition = z.output<typeof definitionSchema>;

export const successors = (node: WorkflowNode): string[] =>
  (node.type === "condition" ? [node.then, node.else] : [node.next]).filter((n): n is string => n !== null);

/** Graph rules a schema cannot express. Returns human-readable problems; empty means valid. */
export function graphProblems(definition: WorkflowDefinition): string[] {
  const problems: string[] = [];
  const byId = new Map<string, WorkflowNode>();
  for (const node of definition.nodes) {
    if (byId.has(node.id)) problems.push(`Duplicate node id "${node.id}"`);
    byId.set(node.id, node);
  }
  if (!byId.has(definition.start)) problems.push(`Start node "${definition.start}" does not exist`);
  for (const node of definition.nodes) {
    for (const target of successors(node))
      if (!byId.has(target)) problems.push(`Node "${node.id}" points to missing node "${target}"`);
    if (node.type === "condition" && !byId.has(node.source))
      problems.push(`Condition "${node.id}" reads missing node "${node.source}"`);
  }
  if (problems.length) return problems;

  // Every path from the start: no cycles (loops are not supported), approval before customer-facing nodes.
  const reached = new Set<string>();
  const walk = (nodeId: string, path: string[], approved: boolean) => {
    if (path.includes(nodeId)) {
      problems.push(`Cycle through "${nodeId}" (loops are not supported)`);
      return;
    }
    reached.add(nodeId);
    const node = byId.get(nodeId)!;
    if (CUSTOMER_FACING.has(node.type) && !approved)
      problems.push(`"${node.id}" (${node.type}) needs an approval node before it on every path`);
    for (const target of successors(node)) walk(target, [...path, nodeId], approved || node.type === "approval");
  };
  walk(definition.start, [], false);
  for (const node of definition.nodes) if (!reached.has(node.id)) problems.push(`Node "${node.id}" can never run`);
  return [...new Set(problems)];
}

/** Parses and validates a definition; throws a list of problems for the editor. */
export function validateDefinition(
  input: unknown,
): { ok: true; definition: WorkflowDefinition } | { ok: false; problems: string[] } {
  const parsed = definitionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, problems: parsed.error.issues.map((i) => `${i.path.join(".") || "definition"}: ${i.message}`) };
  }
  const problems = graphProblems(parsed.data);
  return problems.length ? { ok: false, problems } : { ok: true, definition: parsed.data };
}
