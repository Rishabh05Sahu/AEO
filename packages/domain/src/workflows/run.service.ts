import { conflict, forbidden, isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import type { JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";
import { queueAdvance } from "./advance.job";
import { definitionSchema } from "./definition";
import { approvalDecisionSchema, TERMINAL } from "./workflows.schema";

async function requireRun(tx: Tx, runId: string) {
  const run = isUuid(runId) ? await tx.workflowRun.findFirst({ where: { id: runId } }) : null;
  if (!run) throw notFound("Run");
  return run;
}

/** Starts a run of the workflow's current version, acting as `principalId`. */
export async function createRun(
  tx: Tx,
  organizationId: string,
  workflowId: string,
  principalId: string,
  trigger: "manual" | "schedule",
) {
  const workflow = await tx.workflow.findFirst({
    where: { id: workflowId },
    include: { versions: { orderBy: { number: "desc" }, take: 1 } },
  });
  if (!workflow) throw notFound("Workflow");
  if (workflow.status !== "active") throw conflict("This workflow is paused or archived");
  const version = workflow.versions.find((v) => v.id === workflow.currentVersionId) ?? workflow.versions[0];
  if (!version) throw validationFailed("This workflow has no version");
  const definition = definitionSchema.parse(version.definition);
  return tx.workflowRun.create({
    data: {
      organizationId,
      workflowId,
      versionId: version.id,
      brandId: workflow.brandId,
      trigger,
      principalId,
      cursor: definition.start,
    },
  });
}

export async function startRun(ctx: TenantContext, queue: JobQueue, workflowId: string) {
  assertPermission(ctx, "agent:run");
  const run = await withTenant(ctx.organizationId, async (tx) => {
    const created = await createRun(tx, ctx.organizationId, workflowId, ctx.userId, "manual");
    await recordAudit(tx, ctx, { action: "workflow.run_started", targetType: "workflow_run", targetId: created.id });
    return created;
  });
  await queueAdvance(queue, ctx.organizationId, run.id, 0, ctx.userId);
  return run;
}

/** AGT-50: pause (stops at the next checkpoint), resume, cancel, or retry a failed run from its failed node. */
export async function controlRun(
  ctx: TenantContext,
  queue: JobQueue,
  runId: string,
  action: "pause" | "resume" | "cancel" | "retry",
) {
  assertPermission(ctx, "agent:run");
  const requeue = await withTenant(ctx.organizationId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM workflow_runs WHERE id = ${runId}::uuid FOR UPDATE`;
    const run = await requireRun(tx, runId);
    const allowed =
      action === "pause"
        ? ["queued", "running"]
        : action === "resume"
          ? ["paused"]
          : action === "retry"
            ? ["failed"]
            : null;
    if (allowed ? !allowed.includes(run.status) : TERMINAL.has(run.status))
      throw conflict(`Cannot ${action} a ${run.status} run`);
    if (action === "cancel") {
      await tx.approvalRequest.updateMany({ where: { runId, status: "pending" }, data: { status: "cancelled" } });
      await tx.workflowStep.updateMany({
        where: { runId, status: "waiting" },
        data: { status: "failed", errorMessage: "Cancelled", finishedAt: new Date() },
      });
    }
    if (action === "retry") {
      await tx.workflowStep.updateMany({
        where: { runId, status: "running" },
        data: { status: "failed", errorMessage: "Abandoned before retry", finishedAt: new Date() },
      });
    }
    const status = action === "pause" ? "paused" : action === "cancel" ? "cancelled" : "running";
    await tx.workflowRun.update({
      where: { id: runId },
      data: {
        status,
        ...(action === "cancel" ? { cursor: null, finishedAt: new Date() } : { errorMessage: null, finishedAt: null }),
      },
    });
    await recordAudit(tx, ctx, { action: `workflow.run_${action}`, targetType: "workflow_run", targetId: runId });
    return action === "resume" || action === "retry" ? run.stepsUsed : null; // requeue needed
  });
  // Resume and retry get their own key: the advance queued before a pause (same step count) has
  // already been consumed by a no-op delivery, and reusing its key would deduplicate the new one.
  if (requeue !== null) await queueAdvance(queue, ctx.organizationId, runId, Date.now(), ctx.userId);
}

/**
 * AGT-43: decides a pending approval. Requires agent:approve; nobody approves a run acting as
 * themselves except an owner (audited). Rejection ends the run.
 */
export async function decideApproval(ctx: TenantContext, queue: JobQueue, approvalId: string, input: unknown) {
  assertPermission(ctx, "agent:approve");
  const { decision, comment } = parseInput(approvalDecisionSchema, input);
  const run = await withTenant(ctx.organizationId, async (tx) => {
    const approval = isUuid(approvalId) ? await tx.approvalRequest.findFirst({ where: { id: approvalId } }) : null;
    if (!approval) throw notFound("Approval");
    await tx.$queryRaw`SELECT id FROM workflow_runs WHERE id = ${approval.runId}::uuid FOR UPDATE`;
    const current = await requireRun(tx, approval.runId);
    if (approval.status !== "pending" || current.status !== "waiting_approval")
      throw conflict("This approval is no longer pending");
    const selfApproval = current.principalId === ctx.userId;
    if (selfApproval && ctx.role !== "owner") throw forbidden("Someone other than the run's principal must approve");
    const version = await tx.workflowVersion.findUniqueOrThrow({ where: { id: current.versionId } });
    const node = definitionSchema.parse(version.definition).nodes.find((n) => n.id === current.cursor);
    if (node?.type !== "approval") throw conflict("The run is not at an approval step");

    await tx.approvalRequest.update({
      where: { id: approval.id },
      data: { status: decision, decidedById: ctx.userId, comment: comment ?? null, decidedAt: new Date() },
    });
    await tx.workflowStep.update({
      where: { id: approval.stepId },
      data: {
        status: decision === "approved" ? "succeeded" : "rejected",
        output: { count: decision === "approved" ? 1 : 0, decision, by: ctx.userId },
        finishedAt: new Date(),
      },
    });
    const updated = await tx.workflowRun.update({
      where: { id: current.id },
      data:
        decision === "approved"
          ? {
              status: node.next ? "running" : "succeeded",
              cursor: node.next,
              ...(node.next ? {} : { finishedAt: new Date() }),
            }
          : { status: "rejected", cursor: null, finishedAt: new Date() },
    });
    await recordAudit(tx, ctx, {
      action: `workflow.${decision}`,
      targetType: "workflow_run",
      targetId: current.id,
      metadata: { node: node.id, selfApproval },
    });
    return updated;
  });
  if (run.status === "running") await queueAdvance(queue, ctx.organizationId, run.id, run.stepsUsed, ctx.userId);
}
