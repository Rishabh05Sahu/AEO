import { AnswerEngineError } from "@acknowleg/answer-engines";
import { isAppError } from "@acknowleg/core";
import { withTenant, type Prisma } from "@acknowleg/db";
import { enqueueJob, NonRetryableJobError, registerJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, resolveTenantById } from "@acknowleg/tenancy";
import { getWorkerQueue } from "../shared/worker-queue";
import { claimStep } from "./claim-step";
import { SIDE_EFFECTS } from "./definition";
import { executeNode, type NodeOutput } from "./nodes";
import { advanceJob } from "./workflows.schema";

const toJson = (value: unknown) => value as Prisma.InputJsonValue;

const compare = (left: number, op: string, right: number) =>
  op === ">"
    ? left > right
    : op === ">="
      ? left >= right
      : op === "=="
        ? left === right
        : op === "<"
          ? left < right
          : left <= right;

/** Queues the next step; the key (run, step count) makes a duplicate enqueue a no-op. */
export async function queueAdvance(
  queue: JobQueue,
  organizationId: string,
  runId: string,
  step: number,
  createdById?: string,
) {
  await enqueueJob(queue, advanceJob, { runId }, { organizationId, createdById, idempotencyKey: `${runId}:${step}` });
}

/** AGT-44/47/48/50 (ADR 0026): executes the run's next node, records it and enqueues the next one. */
export const advanceRegistration = registerJob(advanceJob, async (job) => {
  const { organizationId, input } = job;
  const claim = await claimStep(organizationId, input.runId, job.jobRunId);
  if (claim.kind === "stop") return { stopped: claim.reason };
  const { node, stepId } = claim;
  const started = Date.now();

  let output: NodeOutput;
  let modelCalls = 0;
  let next: string | null;
  try {
    // The principal's membership and permissions as of now, not as of when the run started.
    const ctx = await resolveTenantById(claim.principalId, organizationId);
    assertPermission(ctx, "agent:run");
    if (node.type === "condition") {
      const count = claim.previous.get(node.source)?.output.count ?? 0;
      const result = compare(count, node.op, node.value);
      output = { count, result };
      next = result ? node.then : node.else;
    } else {
      ({ output, modelCalls } = await executeNode(node, {
        ctx,
        brandId: claim.brandId,
        runId: input.runId,
        stepId,
        jobRunId: job.jobRunId,
        previous: claim.previous,
      }));
      next = node.next;
    }
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
    const permanent =
      SIDE_EFFECTS.has(node.type) ||
      error instanceof NonRetryableJobError ||
      (isAppError(error) && error.code !== "INTERNAL") ||
      (error instanceof AnswerEngineError && !error.retryable) ||
      job.isFinalAttempt;
    await withTenant(organizationId, async (tx) => {
      await tx.workflowStep.update({
        where: { id: stepId },
        data: { status: "failed", errorMessage: message, finishedAt: new Date() },
      });
      await tx.workflowRun.update({
        where: { id: input.runId },
        data: {
          activeMs: { increment: Date.now() - started },
          ...(permanent ? { status: "failed", errorMessage: message, finishedAt: new Date() } : {}),
        },
      });
    });
    // Side effects are never retried automatically (they may have happened); read-only steps are.
    if (permanent) throw new NonRetryableJobError(message);
    throw error;
  }

  const finished = await withTenant(organizationId, async (tx) => {
    await tx.workflowStep.update({
      where: { id: stepId },
      data: { status: "succeeded", output: toJson(output), modelCalls, finishedAt: new Date() },
    });
    // Paused or cancelled while the step ran: record it, but leave the status the member set.
    const current = await tx.workflowRun.findUniqueOrThrow({ where: { id: input.runId }, select: { status: true } });
    const completes = !next && current.status === "running";
    return tx.workflowRun.update({
      where: { id: input.runId },
      data: {
        cursor: current.status === "cancelled" ? null : next,
        modelCallsUsed: { increment: modelCalls },
        activeMs: { increment: Date.now() - started },
        ...(completes ? { status: "succeeded", finishedAt: new Date() } : {}),
      },
    });
  });
  if (finished.cursor && finished.status === "running") {
    await queueAdvance(getWorkerQueue(), organizationId, input.runId, finished.stepsUsed);
  }
  return { node: node.id, next, modelCalls };
});
