import type { WorkflowDefinition, WorkflowNode } from "@acknowleg/domain/workflows";

const describe = (node: WorkflowNode): string => {
  switch (node.type) {
    case "tool":
      return `Read: ${node.tool.replaceAll("_", " ")}`;
    case "detect_opportunities":
      return "Find opportunities";
    case "ai_summary":
      return `AI summary: “${node.instruction}”`;
    case "condition":
      return `If ${node.source} count ${node.op} ${node.value}`;
    case "approval":
      return `Wait for approval: “${node.title}”`;
    case "notify":
      return `Notify the team: “${node.title}”`;
    case "create_project":
      return `Create project “${node.name}” with suggested tasks`;
    case "publish_content":
      return `Publish content to WordPress (${node.mode})`;
  }
};

/** AGT-26 (v1): the workflow as a readable flow, following the graph from the start node. */
export function FlowView({ definition }: { definition: WorkflowDefinition }) {
  const byId = new Map(definition.nodes.map((n) => [n.id, n]));
  const render = (id: string | null, seen: Set<string>): React.ReactNode => {
    if (!id) return <li className="text-muted-foreground">End</li>;
    const node = byId.get(id);
    if (!node || seen.has(id)) return null;
    const next = new Set(seen).add(id);
    return (
      <>
        <li>
          <span className="font-mono text-xs text-muted-foreground">{node.id}</span> {describe(node)}
          {node.type === "condition" ? (
            <div className="mt-1 grid gap-2 border-l-2 pl-3 md:grid-cols-2">
              <div>
                <p className="text-xs font-medium">Then</p>
                <ol className="space-y-1">{render(node.then, next)}</ol>
              </div>
              <div>
                <p className="text-xs font-medium">Else</p>
                <ol className="space-y-1">{render(node.else, next)}</ol>
              </div>
            </div>
          ) : null}
        </li>
        {node.type === "condition" ? null : render(node.next, next)}
      </>
    );
  };
  return (
    <div className="space-y-2 text-sm">
      <p className="text-xs text-muted-foreground">
        Limits: {definition.limits.maxSteps} steps, {definition.limits.maxModelCalls} AI model calls,{" "}
        {definition.limits.maxMinutes} minutes of work per run.
      </p>
      <ol className="space-y-1" aria-label="Workflow steps">
        {render(definition.start, new Set())}
      </ol>
    </div>
  );
}
