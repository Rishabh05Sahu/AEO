import { AnswerEngineError, CELL_WRITER_VERSION, getCellWriter } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { tenantKey } from "@acknowleg/storage";
import { meteredModelCall } from "../competitors/model-call";
import { getWorkerQueue } from "../shared/worker-queue";
import { runColumnJob, SHEET_LIMITS } from "./sheets.schema";

const BUDGET_REACHED = "Monthly AI budget reached";

/** Runs `items` through `fn` with at most `limit` in flight. */
async function inPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await fn(item);
    }),
  );
}

/**
 * COL-05: computes one batch of pending cells (5 at a time), each isolated: a failing row is
 * marked failed and the others continue. When the monthly budget runs out, the remaining cells
 * are marked skipped and the run halts. Each batch queues the next until none are pending.
 */
export const runColumnRegistration = registerJob(runColumnJob, async (job) => {
  const { organizationId, input } = job;
  const context = await withTenant(organizationId, async (tx) => {
    const run = await tx.sheetRun.findFirst({ where: { id: input.runId } });
    if (!run || (run.status !== "queued" && run.status !== "running")) return null;
    const [column, sheet, cells] = await Promise.all([
      tx.sheetColumn.findUniqueOrThrow({ where: { id: run.columnId } }),
      tx.sheet.findUniqueOrThrow({ where: { id: run.sheetId }, include: { brand: { select: { name: true } } } }),
      tx.sheetCell.findMany({
        where: { runId: run.id, status: "pending" },
        take: SHEET_LIMITS.batch,
        include: { row: { select: { values: true } } },
      }),
    ]);
    const skill = column.skillId
      ? await tx.skill.findUnique({
          where: { id: column.skillId },
          include: { versions: { orderBy: { number: "desc" }, take: 1 } },
        })
      : null;
    if (run.status === "queued") await tx.sheetRun.update({ where: { id: run.id }, data: { status: "running" } });
    return { run, column, brandName: sheet.brand.name, cells, skillVersion: skill?.versions[0] ?? null };
  });
  if (!context) return { skipped: "run not active" };
  const { run, column, cells, skillVersion } = context;
  if (cells.length === 0) {
    await withTenant(organizationId, (tx) =>
      tx.sheetRun.update({ where: { id: run.id }, data: { status: "done", finishedAt: new Date() } }),
    );
    return { finished: true };
  }
  const writer = getCellWriter();
  if (!writer) throw new NonRetryableJobError("No AI model is configured for AI columns");

  let halted = false;
  const counts = { done: 0, failed: 0 };
  await inPool(cells, SHEET_LIMITS.concurrency, async (cell) => {
    if (halted) return;
    const values = cell.row.values as Record<string, string>;
    const inputs = Object.fromEntries(column.inputKeys.map((k) => [k, values[k] ?? ""]));
    try {
      const raw = await meteredModelCall({
        organizationId,
        jobRunId: job.jobRunId,
        storageKey: tenantKey(organizationId, "sheets", run.id, `${cell.id}.json`),
        call: () =>
          writer.write({
            brandName: context.brandName,
            instruction: column.instruction!,
            skill: skillVersion?.body ?? null,
            inputs,
          }),
        usage: (r) => writer.parse(r).usage,
      });
      if (!raw) {
        halted = true;
        return;
      }
      const { value } = writer.parse(raw);
      await withTenant(organizationId, (tx) =>
        tx.sheetCell.update({
          where: { id: cell.id },
          data: {
            status: "done",
            value,
            errorMessage: null,
            engine: raw.engine,
            model: raw.model,
            writerVersion: CELL_WRITER_VERSION,
            skillVersionId: skillVersion?.id ?? null,
          },
        }),
      );
      counts.done += 1;
    } catch (error) {
      // A provider outage is retried with the whole batch; anything else fails only this row.
      if (error instanceof AnswerEngineError && error.retryable && !job.isFinalAttempt) throw error;
      await withTenant(organizationId, (tx) =>
        tx.sheetCell.update({
          where: { id: cell.id },
          data: { status: "failed", errorMessage: (error as Error).message.slice(0, 300) },
        }),
      );
      counts.failed += 1;
    }
  });

  const finished = await withTenant(organizationId, async (tx) => {
    let skipped = 0;
    if (halted) {
      skipped = (
        await tx.sheetCell.updateMany({
          where: { runId: run.id, status: "pending" },
          data: { status: "skipped", errorMessage: BUDGET_REACHED },
        })
      ).count;
    }
    return tx.sheetRun.update({
      where: { id: run.id },
      data: {
        done: { increment: counts.done },
        failed: { increment: counts.failed },
        skipped: { increment: skipped },
        ...(halted ? { status: "halted", haltReason: BUDGET_REACHED, finishedAt: new Date() } : {}),
      },
    });
  });
  if (!halted && finished.status === "running") {
    const batch = finished.done + finished.failed;
    await enqueueJob(
      getWorkerQueue(),
      runColumnJob,
      { runId: run.id },
      { organizationId, idempotencyKey: `${run.id}:${batch}` },
    );
  }
  return { ...counts, halted };
});
