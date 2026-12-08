import { withTenant, type Prisma, type Tx } from "@acknowleg/db";
import { definitionSchema, SIDE_EFFECTS, type WorkflowDefinition, type WorkflowNode } from "./definition";
import type { NodeOutput } from "./nodes";

const toJson = (value: unknown) => value as Prisma.InputJsonValue;
const INTERRUPTED =
  "Interrupted while running. It may or may not have taken effect; check, then retry the run if it did not.";

export type Claim =
  | { kind: "stop"; reason: string }
  | {
      kind: "execute";
      node: WorkflowNode;
      stepId: string;
      principalId: string;
      brandId: string;
      definition: WorkflowDefinition;
      previous: Map<string, { type: string; output: NodeOutput }>;
    };

async function finish(tx: Tx, runId: string, status: string, errorMessage: string | null = null) {
  await tx.workflowRun.update({
    where: { id: runId },
    data: { status, errorMessage, cursor: null, finishedAt: new Date() },
  });
}

/** Text the approver sees: what the run produced so far and what happens after approval. Written by code. */
function approvalSummary(
  definition: WorkflowDefinition,
  node: WorkflowNode,
  previous: Map<string, { type: string; output: NodeOutput }>,
) {
  const summary = [...previous.values()].reverse().find((s) => s.type === "ai_summary")?.output as
    { paragraphs?: { text: string }[] } | undefined;
  const after: string[] = [];
  let cursor = node.type === "approval" ? node.next : null;
  while (cursor && after.length < 10) {
    const n = definition.nodes.find((x) => x.id === cursor)!;
    after.push(`${n.id} (${n.type})`);
    cursor = n.type === "condition" ? null : n.next;
  }
  return [
    summary?.paragraphs?.map((p) => p.text).join(" ") ?? "",
    after.length ? `If approved, the run continues with: ${after.join(" → ")}.` : "If approved, the run ends.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Under a row lock on the run: finds the node at the cursor, applies the crash and budget rules,
 * and records a "running" step (or a waiting approval). Only one advance can claim a step.
 */
export async function claimStep(organizationId: string, runId: string, jobRunId: string): Promise<Claim> {
  return withTenant(organizationId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM workflow_runs WHERE id = ${runId}::uuid FOR UPDATE`;
    const run = await tx.workflowRun.findFirst({ where: { id: runId }, include: { version: true } });
    if (!run) return { kind: "stop", reason: "missing" };
    if (run.status !== "queued" && run.status !== "running") return { kind: "stop", reason: run.status };
    if (!run.cursor) {
      await finish(tx, runId, "succeeded");
      return { kind: "stop", reason: "succeeded" };
    }
    const definition = definitionSchema.parse(run.version.definition);
    const node = definition.nodes.find((n) => n.id === run.cursor)!;

    const open = await tx.workflowStep.findFirst({
      where: { runId, status: "running" },
      orderBy: { startedAt: "desc" },
    });
    if (open) {
      if (open.jobRunId !== jobRunId) return { kind: "stop", reason: "another advance is executing" };
      // Our own earlier attempt died mid-step (the job is being retried).
      await tx.workflowStep.update({
        where: { id: open.id },
        data: {
          status: "failed",
          errorMessage: SIDE_EFFECTS.has(node.type) ? INTERRUPTED : "Interrupted; retried.",
          finishedAt: new Date(),
        },
      });
      if (SIDE_EFFECTS.has(node.type)) {
        await tx.workflowRun.update({ where: { id: runId }, data: { status: "failed", errorMessage: INTERRUPTED } });
        return { kind: "stop", reason: "interrupted side effect" };
      }
    }

    const { limits } = definition;
    const overBudget =
      run.stepsUsed >= limits.maxSteps
        ? `Step limit (${limits.maxSteps}) reached`
        : node.type === "ai_summary" && run.modelCallsUsed + 1 > limits.maxModelCalls
          ? `Model call limit (${limits.maxModelCalls}) reached`
          : run.activeMs >= limits.maxMinutes * 60_000
            ? `Time limit (${limits.maxMinutes} min) reached`
            : null;
    if (overBudget) {
      await finish(tx, runId, "limit_reached", overBudget);
      return { kind: "stop", reason: "limit_reached" };
    }

    const done = await tx.workflowStep.findMany({
      where: { runId, status: "succeeded" },
      orderBy: { startedAt: "asc" },
    });
    const previous = new Map(done.map((s) => [s.nodeId, { type: s.nodeType, output: s.output as NodeOutput }]));
    const attempt = (await tx.workflowStep.count({ where: { runId, nodeId: node.id } })) + 1;
    const waiting = node.type === "approval";
    const step = await tx.workflowStep.create({
      data: {
        organizationId,
        runId,
        nodeId: node.id,
        nodeType: node.type,
        attempt,
        status: waiting ? "waiting" : "running",
        input: toJson(node),
        jobRunId,
      },
    });
    await tx.workflowRun.update({
      where: { id: runId },
      data: { status: waiting ? "waiting_approval" : "running", stepsUsed: { increment: 1 } },
    });
    if (waiting) {
      await tx.approvalRequest.create({
        data: {
          organizationId,
          runId,
          stepId: step.id,
          title: node.title,
          summary: approvalSummary(definition, node, previous),
        },
      });
      return { kind: "stop", reason: "waiting_approval" };
    }
    return {
      kind: "execute",
      node,
      stepId: step.id,
      principalId: run.principalId,
      brandId: run.brandId,
      definition,
      previous,
    };
  });
}
