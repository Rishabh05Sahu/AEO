import type { Logger } from "@acknowleg/core";
import { withScheduler, withTenant } from "@acknowleg/db";
import { enqueueJob, registerSystemJob, type JobQueue, type SystemJobRegistration } from "@acknowleg/jobs";
import { nextRunAfter } from "../visibility/schedule.service";
import { pageInventoryJob } from "./page-inventory.schema";

const MAX_SCHEDULES_PER_TICK = 50;

/**
 * Finds due inventory schedules (scheduler context: ids and timing only), then claims each one
 * inside its own tenant context and queues a page inventory. The conditional claim makes
 * concurrent dispatchers safe; the idempotency key makes a retried tick queue nothing twice.
 */
export async function dispatchDueInventories(queue: JobQueue, log: Logger, now = new Date()) {
  const due = await withScheduler((tx) =>
    tx.inventorySchedule.findMany({
      where: { isEnabled: true, nextRunAt: { lte: now } },
      select: { id: true, organizationId: true, brandId: true, frequency: true, nextRunAt: true },
      orderBy: { nextRunAt: "asc" },
      take: MAX_SCHEDULES_PER_TICK,
    }),
  );

  let dispatched = 0;
  for (const schedule of due) {
    const claimed = await withTenant(schedule.organizationId, async (tx) => {
      const { count } = await tx.inventorySchedule.updateMany({
        where: { id: schedule.id, isEnabled: true, nextRunAt: { lte: now } },
        data: { nextRunAt: nextRunAfter(now, schedule.frequency), lastRunAt: now },
      });
      if (count === 0) return false;
      await tx.auditLog.create({
        data: {
          organizationId: schedule.organizationId,
          actorUserId: null,
          action: "website.inventory_requested",
          targetType: "brand",
          targetId: schedule.brandId,
          metadata: { source: "schedule" },
        },
      });
      return true;
    });
    if (!claimed) continue;

    const { deduplicated } = await enqueueJob(
      queue,
      pageInventoryJob,
      { brandId: schedule.brandId },
      {
        organizationId: schedule.organizationId,
        idempotencyKey: `${schedule.brandId}:schedule:${schedule.nextRunAt.toISOString()}`,
      },
    );
    await withTenant(schedule.organizationId, (tx) =>
      tx.inventorySchedule.update({
        where: { id: schedule.id },
        data: { lastResult: deduplicated ? "Already queued" : "Inventory queued" },
      }),
    );
    dispatched += 1;
  }
  if (dispatched > 0) log.info({ dispatched }, "scheduled page inventories dispatched");
  return { dispatched };
}

/** Every 10 minutes, UTC. Daily/weekly cadence comes from each schedule's nextRunAt. */
export function inventoryDispatcher(queue: JobQueue): SystemJobRegistration {
  return registerSystemJob(
    { name: "website.dispatch-inventories", cron: "*/10 * * * *", timeoutSeconds: 300 },
    async (log) => {
      await dispatchDueInventories(queue, log);
    },
  );
}
