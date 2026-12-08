import type { Logger } from "@acknowleg/core";
import { withScheduler, withTenant } from "@acknowleg/db";
import { enqueueJob, registerSystemJob, type JobQueue, type SystemJobRegistration } from "@acknowleg/jobs";
import { CHECK_INTERVAL_MS, checkPageJob } from "./watched-page.schema";

const MAX_PAGES_PER_TICK = 100;

/**
 * Queues a check for every due watched page. The scheduler context reads ids and timing only;
 * each page is claimed inside its own tenant, and the idempotency key makes a repeated tick
 * queue nothing twice.
 */
export async function dispatchDuePageChecks(queue: JobQueue, log: Logger, now = new Date()) {
  const due = await withScheduler((tx) =>
    tx.competitorPage.findMany({
      where: { isActive: true, nextCheckAt: { lte: now } },
      select: { id: true, organizationId: true, nextCheckAt: true },
      orderBy: { nextCheckAt: "asc" },
      take: MAX_PAGES_PER_TICK,
    }),
  );
  let dispatched = 0;
  for (const page of due) {
    const claimed = await withTenant(page.organizationId, (tx) =>
      tx.competitorPage.updateMany({
        where: { id: page.id, isActive: true, nextCheckAt: { lte: now } },
        data: { nextCheckAt: new Date(now.getTime() + CHECK_INTERVAL_MS) },
      }),
    );
    if (claimed.count === 0) continue;
    await enqueueJob(
      queue,
      checkPageJob,
      { pageId: page.id },
      { organizationId: page.organizationId, idempotencyKey: `${page.id}:schedule:${page.nextCheckAt.toISOString()}` },
    );
    dispatched += 1;
  }
  if (dispatched > 0) log.info({ dispatched }, "competitor page checks dispatched");
  return { dispatched };
}

/** Every 15 minutes, UTC. Each page is re-read once a day. */
export function pageCheckDispatcher(queue: JobQueue): SystemJobRegistration {
  return registerSystemJob(
    { name: "competitors.dispatch-page-checks", cron: "*/15 * * * *", timeoutSeconds: 300 },
    async (log) => {
      await dispatchDuePageChecks(queue, log);
    },
  );
}
