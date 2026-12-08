import { isAppError, type Logger } from "@acknowleg/core";
import { withScheduler, withTenant } from "@acknowleg/db";
import { registerSystemJob, type JobQueue, type SystemJobRegistration } from "@acknowleg/jobs";
import { queueBrandRuns } from "./queue-runs";
import { nextRunAfter } from "./schedule.service";

const MAX_SCHEDULES_PER_TICK = 50;
const MAX_RESULT_LENGTH = 500;

/**
 * Finds due schedules (scheduler context: ids and timing only), then claims and runs each one
 * inside its own tenant context. The conditional claim makes concurrent dispatchers safe.
 */
export async function dispatchDueSchedules(queue: JobQueue, log: Logger, now = new Date()) {
  const due = await withScheduler((tx) =>
    tx.monitoringSchedule.findMany({
      where: { isEnabled: true, nextRunAt: { lte: now } },
      select: { id: true, organizationId: true, brandId: true, frequency: true },
      orderBy: { nextRunAt: "asc" },
      take: MAX_SCHEDULES_PER_TICK,
    }),
  );

  let dispatched = 0;
  for (const schedule of due) {
    const claimed = await withTenant(schedule.organizationId, (tx) =>
      tx.monitoringSchedule.updateMany({
        where: { id: schedule.id, isEnabled: true, nextRunAt: { lte: now } },
        data: { nextRunAt: nextRunAfter(now, schedule.frequency), lastRunAt: now },
      }),
    );
    if (claimed.count === 0) continue;

    const result = await queueBrandRuns(queue, schedule.organizationId, schedule.brandId, {
      userId: null,
      source: "schedule",
    }).then(
      ({ queued }) => `Queued ${queued} run${queued === 1 ? "" : "s"}`,
      (error: unknown) => {
        if (!isAppError(error)) log.error({ err: error, scheduleId: schedule.id }, "scheduled monitoring failed");
        return `Skipped: ${isAppError(error) ? error.message : "unexpected error"}`;
      },
    );
    await withTenant(schedule.organizationId, (tx) =>
      tx.monitoringSchedule.update({
        where: { id: schedule.id },
        data: { lastResult: result.slice(0, MAX_RESULT_LENGTH) },
      }),
    );
    dispatched += 1;
  }
  if (dispatched > 0) log.info({ dispatched }, "scheduled monitoring dispatched");
  return { dispatched };
}

/** Every 10 minutes, UTC. Daily/weekly cadence comes from each schedule's nextRunAt. */
export function monitoringDispatcher(queue: JobQueue): SystemJobRegistration {
  return registerSystemJob(
    { name: "visibility.dispatch-schedules", cron: "*/10 * * * *", timeoutSeconds: 300 },
    async (log) => {
      await dispatchDueSchedules(queue, log);
    },
  );
}
