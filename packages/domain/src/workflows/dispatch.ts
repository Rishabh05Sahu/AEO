import type { Logger } from "@acknowleg/core";
import { withScheduler, withTenant } from "@acknowleg/db";
import { registerSystemJob, type JobQueue } from "@acknowleg/jobs";
import { nextRunAfter } from "../visibility/schedule.service";
import { queueAdvance } from "./advance.job";
import { createRun } from "./run.service";

const MAX_PER_TICK = 50;

/**
 * AGT-28: finds due workflows (scheduler context: ids and timing only), claims each in its tenant
 * context and starts a run as the workflow's owner. A workflow with a run still in progress is
 * skipped for this occurrence; an owner who left the organization stops the schedule.
 */
export async function dispatchDueWorkflows(queue: JobQueue, log: Logger, now = new Date()) {
  const due = await withScheduler((tx) =>
    tx.workflow.findMany({
      where: { status: "active", schedule: { not: null }, nextRunAt: { lte: now } },
      select: { id: true, organizationId: true },
      orderBy: { nextRunAt: "asc" },
      take: MAX_PER_TICK,
    }),
  );
  let started = 0;
  for (const item of due) {
    const run = await withTenant(item.organizationId, async (tx) => {
      const workflow = await tx.workflow.findFirst({
        where: { id: item.id, status: "active", nextRunAt: { lte: now } },
      });
      if (!workflow?.schedule) return null;
      const claimed = await tx.workflow.updateMany({
        where: { id: workflow.id, nextRunAt: workflow.nextRunAt },
        data: { nextRunAt: nextRunAfter(now, workflow.schedule as "daily" | "weekly"), lastRunAt: now },
      });
      if (claimed.count === 0) return null;
      const member = await tx.membership.findFirst({
        where: { organizationId: item.organizationId, userId: workflow.ownerId },
      });
      if (!member) {
        await tx.workflow.update({
          where: { id: workflow.id },
          data: { schedule: null, nextRunAt: null, status: "paused" },
        });
        return null;
      }
      const active = await tx.workflowRun.count({
        where: { workflowId: workflow.id, status: { in: ["queued", "running", "waiting_approval", "paused"] } },
      });
      if (active) return null;
      return createRun(tx, item.organizationId, workflow.id, workflow.ownerId, "schedule");
    });
    if (!run) continue;
    await queueAdvance(queue, item.organizationId, run.id, 0);
    started += 1;
  }
  if (started) log.info({ started }, "scheduled workflow runs started");
  return { started };
}

export function workflowDispatcher(queue: JobQueue) {
  return registerSystemJob({ name: "workflows.dispatch", cron: "*/10 * * * *", timeoutSeconds: 300 }, async (log) => {
    await dispatchDueWorkflows(queue, log);
  });
}
