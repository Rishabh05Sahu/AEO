import { getAnalyst, type ToolResult } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { NonRetryableJobError } from "@acknowleg/jobs";
import { tenantKey } from "@acknowleg/storage";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { ANALYST_TOOLS } from "../analyst/tools/catalog";
import { verifyAnswer } from "../analyst/verify-answer";
import { meteredModelCall } from "../competitors/model-call";
import { requestPublication } from "../content/publish.service";
import { notifyMembers } from "../notifications";
import { runDetectors } from "../opportunities/detect/run-detectors";
import { createProject } from "../opportunities/project.service";
import { addTask } from "../opportunities/task.service";
import { recordOpportunities } from "../opportunities/record-opportunities";
import { getWorkerQueue } from "../shared/worker-queue";
import type { WorkflowNode } from "./definition";

/** What a node produced. `count` is what conditions compare (items found, paragraphs written…). */
export interface NodeOutput {
  count: number;
  [key: string]: unknown;
}

export interface NodeContext {
  ctx: TenantContext;
  brandId: string;
  runId: string;
  stepId: string;
  /** The advance job execution, for usage records. */
  jobRunId: string;
  /** Outputs of the run's succeeded steps, by node id, in execution order. */
  previous: Map<string, { type: string; output: NodeOutput }>;
}

const latestSummary = (previous: NodeContext["previous"]) =>
  [...previous.values()].reverse().find((s) => s.type === "ai_summary")?.output as
    (NodeOutput & { paragraphs: { text: string }[]; actions: { title: string }[] }) | undefined;

/** AGT-33..38: executes one allowlisted node as the run's principal. Approval and condition nodes are handled by the runtime. */
export async function executeNode(
  node: WorkflowNode,
  nc: NodeContext,
): Promise<{ output: NodeOutput; modelCalls: number }> {
  const { ctx, brandId } = nc;
  switch (node.type) {
    case "tool": {
      const tool = ANALYST_TOOLS.find((t) => t.spec.name === node.tool)!;
      const result = await tool.run(ctx, brandId, tool.args.parse(node.args));
      return { output: { ...result, count: result.count ?? result.facts.length }, modelCalls: 0 };
    }
    case "detect_opportunities": {
      assertPermission(ctx, "project:write");
      const detected = await runDetectors(ctx.organizationId, brandId);
      if (!detected) throw new NonRetryableJobError("Brand no longer exists");
      const recorded = await recordOpportunities(ctx.organizationId, brandId, detected);
      return { output: { ...recorded, count: recorded.detected }, modelCalls: 0 };
    }
    case "ai_summary": {
      const model = getAnalyst();
      if (!model) throw new NonRetryableJobError("No AI model is configured");
      const results: ToolResult[] = [...nc.previous.entries()]
        .filter(([, s]) => s.type === "tool")
        .map(([nodeId, s], i) => ({
          id: `T${i + 1}`,
          tool: nodeId,
          facts: (s.output.facts as string[] | undefined) ?? [],
        }));
      const brand = await withTenant(ctx.organizationId, (tx) =>
        tx.brand.findFirstOrThrow({ where: { id: brandId }, select: { name: true } }),
      );
      const raw = await meteredModelCall({
        organizationId: ctx.organizationId,
        jobRunId: nc.jobRunId,
        storageKey: tenantKey(ctx.organizationId, "workflows", nc.runId, `${nc.stepId}.json`),
        call: () => model.compose({ brandName: brand.name, question: node.instruction, history: [], results }),
        usage: (r) => model.parseComposition(r).usage,
      });
      if (!raw) throw new NonRetryableJobError("Monthly answer-engine call limit reached");
      const verified = verifyAnswer(model.parseComposition(raw), results);
      return { output: { ...verified, sources: results, count: verified.paragraphs.length }, modelCalls: 1 };
    }
    case "notify": {
      assertPermission(ctx, "agent:run");
      const summary = latestSummary(nc.previous);
      const sent = await withTenant(ctx.organizationId, (tx) =>
        notifyMembers(
          tx,
          ctx.organizationId,
          {
            kind: "workflow.notify",
            title: node.title,
            body: (summary?.paragraphs.map((p) => p.text).join(" ") ?? "").slice(0, 280),
            link: `brands/${brandId}/agents/runs/${nc.runId}`,
            sourceId: nc.stepId,
          },
          { brandId },
        ),
      );
      return { output: { count: sent, recipients: sent }, modelCalls: 0 };
    }
    case "create_project": {
      const summary = latestSummary(nc.previous);
      const project = await createProject(ctx, brandId, {
        name: `${node.name} (${new Date().toISOString().slice(0, 10)})`.slice(0, 150),
        objective: (summary?.paragraphs.map((p) => p.text).join(" ") ?? "Created by a workflow.").slice(0, 1000),
      });
      for (const action of summary?.actions.slice(0, 5) ?? []) {
        await addTask(ctx, brandId, project.id, { title: action.title.slice(0, 300) });
      }
      return { output: { count: 1, projectId: project.id, tasks: summary?.actions.length ?? 0 }, modelCalls: 0 };
    }
    case "publish_content": {
      const publication = await requestPublication(ctx, getWorkerQueue(), brandId, node.documentId, {
        connectionId: node.connectionId,
        mode: node.mode,
      });
      return { output: { count: 1, publicationId: publication.id }, modelCalls: 0 };
    }
    case "condition":
    case "approval":
      throw new Error(`${node.type} nodes are handled by the runtime`);
  }
}
