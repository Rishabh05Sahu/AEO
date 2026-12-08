import { getConfiguredEngines } from "@acknowleg/answer-engines";
import { conflict, isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { findBrand } from "../brands/brand.repository";
import { remainingAnswerEngineCalls } from "../usage";
import { runPromptJob } from "./run-prompt.job";

export interface RunActor {
  /** null for automatic (scheduled) runs. */
  userId: string | null;
  source: "manual" | "schedule";
}

/**
 * Creates one prompt run per active prompt per configured engine and enqueues them.
 * Shared by the "Run monitoring now" action and the scheduler; callers authorize first.
 */
export async function queueBrandRuns(
  queue: JobQueue,
  organizationId: string,
  brandId: string,
  actor: RunActor,
): Promise<{ queued: number }> {
  const engines = [...getConfiguredEngines().keys()];
  if (engines.length === 0) throw validationFailed("No answer engine is configured for this workspace");

  const runs = await withTenant(organizationId, async (tx) => {
    const brand = isUuid(brandId) ? await findBrand(tx, organizationId, brandId) : null;
    if (!brand) throw notFound("Brand");
    const prompts = await tx.prompt.findMany({ where: { brandId, isActive: true }, select: { id: true } });
    if (prompts.length === 0) throw validationFailed("Add at least one active prompt first");

    const needed = prompts.length * engines.length;
    const remaining = await remainingAnswerEngineCalls(tx, organizationId);
    if (needed > remaining) {
      throw conflict(`This needs ${needed} answer-engine calls but only ${remaining} remain this month`);
    }
    const created = await tx.promptRun.createManyAndReturn({
      data: prompts.flatMap((prompt) =>
        engines.map((engine) => ({ organizationId, brandId, promptId: prompt.id, engine })),
      ),
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        organizationId,
        actorUserId: actor.userId,
        action: "visibility.runs_requested",
        targetType: "brand",
        targetId: brandId,
        metadata: { runs: created.length, engines, source: actor.source },
      },
    });
    return created;
  });

  for (const run of runs) {
    await enqueueJob(
      queue,
      runPromptJob,
      { promptRunId: run.id },
      {
        organizationId,
        createdById: actor.userId ?? undefined,
        idempotencyKey: run.id,
      },
    );
  }
  return { queued: runs.length };
}
