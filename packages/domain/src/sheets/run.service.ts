import { createHash } from "node:crypto";
import { getCellWriter } from "@acknowleg/answer-engines";
import { conflict, isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { remainingAnswerEngineCalls } from "../usage";
import { currentSkillVersion } from "../skills/skill.service";
import { requireSheet } from "./sheet.service";
import { runColumnJob } from "./sheets.schema";

const valuesOf = (values: unknown) => values as Record<string, string>;

export const inputHash = (instruction: string, skillVersionId: string | null, inputs: Record<string, string>) =>
  createHash("sha256")
    .update(JSON.stringify([instruction, skillVersionId, inputs]))
    .digest("hex");

/** Rows whose cell is missing, failed, skipped, or computed from different inputs, instruction or skill version. */
async function plan(tx: Tx, sheetId: string, columnId: string) {
  const column = isUuid(columnId)
    ? await tx.sheetColumn.findFirst({ where: { id: columnId, sheetId, kind: "ai" } })
    : null;
  if (!column?.instruction) throw notFound("AI column");
  const skill = column.skillId ? await currentSkillVersion(tx, column.skillId) : null;
  const [rows, cells] = await Promise.all([
    tx.sheetRow.findMany({ where: { sheetId }, select: { id: true, values: true }, orderBy: { position: "asc" } }),
    tx.sheetCell.findMany({ where: { columnId }, select: { rowId: true, status: true, inputHash: true } }),
  ]);
  const byRow = new Map(cells.map((c) => [c.rowId, c]));
  const work = rows.flatMap((row) => {
    const inputs = Object.fromEntries(column.inputKeys.map((k) => [k, valuesOf(row.values)[k] ?? ""]));
    const hash = inputHash(column.instruction!, skill?.id ?? null, inputs);
    const cell = byRow.get(row.id);
    return cell && cell.status === "done" && cell.inputHash === hash ? [] : [{ rowId: row.id, hash }];
  });
  return { column, skill, work, unchanged: rows.length - work.length };
}

/** COL-05 acceptance 1: what a run would cost before it starts (one AI call per row to compute). */
export async function estimateColumnRun(ctx: TenantContext, brandId: string, sheetId: string, columnId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireSheet(tx, ctx, brandId, sheetId);
    const { work, unchanged } = await plan(tx, sheetId, columnId);
    return {
      rows: work.length,
      unchanged,
      calls: work.length,
      remainingCalls: await remainingAnswerEngineCalls(tx, ctx.organizationId),
    };
  });
}

/** Queues the rows that need computing; done rows with unchanged inputs are left alone. */
export async function startColumnRun(
  ctx: TenantContext,
  queue: JobQueue,
  brandId: string,
  sheetId: string,
  columnId: string,
) {
  assertPermission(ctx, "sheet:write");
  assertPermission(ctx, "agent:run");
  if (!getCellWriter()) throw validationFailed("No AI model is configured for AI columns");
  const run = await withTenant(ctx.organizationId, async (tx) => {
    await requireSheet(tx, ctx, brandId, sheetId);
    const active = await tx.sheetRun.count({ where: { columnId, status: { in: ["queued", "running"] } } });
    if (active) throw conflict("This column is already running");
    const { work } = await plan(tx, sheetId, columnId);
    if (work.length === 0) throw conflict("Every row is up to date");
    const created = await tx.sheetRun.create({
      data: { organizationId: ctx.organizationId, sheetId, columnId, total: work.length, requestedById: ctx.userId },
    });
    // Two bulk statements, not one upsert per row: 2,000 rows must fit in one short transaction.
    // The cells replaced here are failed, skipped or stale; their old values are not kept.
    await tx.sheetCell.deleteMany({ where: { columnId, rowId: { in: work.map((w) => w.rowId) } } });
    await tx.sheetCell.createMany({
      data: work.map((item) => ({
        organizationId: ctx.organizationId,
        sheetId,
        rowId: item.rowId,
        columnId,
        status: "pending",
        inputHash: item.hash,
        runId: created.id,
      })),
    });
    return created;
  });
  await enqueueJob(
    queue,
    runColumnJob,
    { runId: run.id },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${run.id}:0` },
  );
  return run;
}

export async function cancelColumnRun(ctx: TenantContext, brandId: string, sheetId: string, runId: string) {
  assertPermission(ctx, "sheet:write");
  await withTenant(ctx.organizationId, async (tx) => {
    await requireSheet(tx, ctx, brandId, sheetId);
    const run = isUuid(runId) ? await tx.sheetRun.findFirst({ where: { id: runId, sheetId } }) : null;
    if (!run) throw notFound("Run");
    if (run.status !== "queued" && run.status !== "running") throw conflict("This run has finished");
    const { count } = await tx.sheetCell.updateMany({
      where: { runId, status: "pending" },
      data: { status: "skipped", errorMessage: "Run cancelled" },
    });
    await tx.sheetRun.update({
      where: { id: runId },
      data: { status: "cancelled", skipped: { increment: count }, finishedAt: new Date() },
    });
  });
}
