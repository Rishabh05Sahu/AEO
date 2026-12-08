import { FixtureCellWriter, setCellWriterOverride } from "@acknowleg/answer-engines";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { JOB_REGISTRATIONS, setWorkerQueue } from "@acknowleg/domain/jobs";
import {
  addColumn,
  createSheet,
  estimateColumnRun,
  exportSheet,
  getSheet,
  importRows,
  startColumnRun,
} from "@acknowleg/domain/sheets";
import { createSkill, saveSkillVersion } from "@acknowleg/domain/skills";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

let org: TenantFixture;
let member: TenantContext;
let brandId: string;
let queue: ReturnType<typeof recordingQueue>;
let delivered = 0;
let calls = 0;

async function drain(limit = 200) {
  while (delivered < queue.sent.length && limit-- > 0) {
    const envelope = queue.sent[delivered++]!;
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, {
      retryCount: 0,
      retryLimit: registration.definition.retryLimit,
    }).catch(() => undefined);
  }
}

const rowsCsv = (n: number, failAt: number[] = []) =>
  ["Topic", ...Array.from({ length: n }, (_, i) => (failAt.includes(i) ? `topic ${i} FAIL_ROW` : `topic ${i}`))].join(
    "\n",
  );

async function sheetWithRows(n: number, failAt: number[] = []) {
  const sheet = await createSheet(member, brandId, { name: "Research", template: "prompt_research" });
  await importRows(member, brandId, sheet.id, rowsCsv(n, failAt));
  const { columns } = await getSheet(member, brandId, sheet.id);
  return { sheet, ai: columns.find((c) => c.kind === "ai")! };
}

const statusCounts = async (columnId: string) => {
  const groups = await getOwnerDb().sheetCell.groupBy({ by: ["status"], where: { columnId }, _count: { _all: true } });
  return Object.fromEntries(groups.map((g) => [g.status, g._count._all]));
};

beforeEach(async () => {
  await resetDatabase();
  queue = recordingQueue();
  delivered = 0;
  calls = 0;
  setWorkerQueue(queue);
  const fixture = new FixtureCellWriter();
  setCellWriterOverride({
    engine: fixture.engine,
    label: fixture.label,
    write: (request) => {
      calls += 1;
      return fixture.write(request);
    },
    parse: (raw) => fixture.parse(raw),
  });
  org = await createTenant("Sheets Org");
  const user = await seedUser("Analyst");
  await seedMembership(org.organizationId, user.id, "member");
  member = await resolveTenantById(user.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
});

afterEach(() => {
  setWorkerQueue(undefined);
  setCellWriterOverride(undefined);
});

describe("sheets (Phase 10 exit criterion)", () => {
  it("runs a 1,000-row AI column in batches with per-row status, isolated failures, re-runs only what changed, and exports", async () => {
    // The default plan allows 300 AI calls a month; this organization's plan allows 5,000.
    await getOwnerDb().entitlement.create({
      data: { organizationId: org.organizationId, key: "answer_engine.calls.monthly", limitValue: 5000 },
    });
    const { sheet, ai } = await sheetWithRows(1000, [7, 512]);
    expect(await estimateColumnRun(member, brandId, sheet.id, ai.id)).toMatchObject({
      rows: 1000,
      unchanged: 0,
      calls: 1000,
    });

    await startColumnRun(member, queue, brandId, sheet.id, ai.id);
    await drain();
    expect(await statusCounts(ai.id)).toEqual({ done: 998, failed: 2 });
    const run = await getOwnerDb().sheetRun.findFirstOrThrow({ where: { columnId: ai.id } });
    expect(run).toMatchObject({ status: "done", total: 1000, done: 998, failed: 2, skipped: 0 });
    expect(queue.sent.length).toBeGreaterThanOrEqual(1000 / 25);
    expect(await getOwnerDb().usageEvent.count({ where: { organizationId: org.organizationId } })).toBe(998);

    // Re-running only touches the failed rows (still failing) — nothing else is recomputed.
    expect(await estimateColumnRun(member, brandId, sheet.id, ai.id)).toMatchObject({ rows: 2, unchanged: 998 });
    calls = 0;
    await startColumnRun(member, queue, brandId, sheet.id, ai.id);
    await drain();
    expect(calls).toBe(2);
    await expect(startColumnRun(member, queue, brandId, sheet.id, ai.id)).resolves.toBeDefined();
    await drain();

    const page = await getSheet(member, brandId, sheet.id, { columnId: ai.id, status: "failed" });
    expect(page.matching).toBe(2);
    expect(page.rows[0]!.cellMap.get(ai.id)).toMatchObject({ status: "failed", errorMessage: "Synthetic failure" });

    const csv = await exportSheet(member, brandId, sheet.id, "csv", { columnId: ai.id, status: "failed" });
    expect(csv.body.split("\r\n").filter(Boolean)).toEqual([
      "topic,buyer_questions,buyer_questions__status",
      "topic 7 FAIL_ROW,,failed",
      "topic 512 FAIL_ROW,,failed",
    ]);
    const json = JSON.parse(
      (await exportSheet(member, brandId, sheet.id, "json", { text: "topic 999" })).body,
    ) as Record<string, string>[];
    expect(json).toEqual([
      { topic: "topic 999", buyer_questions: "fixture: topic 999", buyer_questions__status: "done" },
    ]);
  }, 120_000);

  it("halts at the monthly budget and marks the rest skipped", async () => {
    await getOwnerDb().entitlement.create({
      data: { organizationId: org.organizationId, key: "answer_engine.calls.monthly", limitValue: 30 },
    });
    const { sheet, ai } = await sheetWithRows(100);
    expect(await estimateColumnRun(member, brandId, sheet.id, ai.id)).toMatchObject({ calls: 100, remainingCalls: 30 });
    await startColumnRun(member, queue, brandId, sheet.id, ai.id);
    await drain();
    expect(await statusCounts(ai.id)).toEqual({ done: 30, skipped: 70 });
    expect(await getOwnerDb().sheetRun.findFirstOrThrow({ where: { columnId: ai.id } })).toMatchObject({
      status: "halted",
      haltReason: "Monthly AI budget reached",
    });
  });

  it("records the skill version used and recomputes rows when the skill changes", async () => {
    const skill = await createSkill(member, { libraryKey: "buyer_question_research" });
    const sheet = await createSheet(member, brandId, { name: "With skill" });
    await importRows(member, brandId, sheet.id, "Item\nanalytics\nseo");
    const column = await addColumn(member, brandId, sheet.id, {
      kind: "ai",
      name: "Questions",
      instruction: "Write one buyer question",
      inputKeys: ["item"],
      skillId: skill.id,
    });
    await startColumnRun(member, queue, brandId, sheet.id, column.id);
    await drain();
    const first = await getOwnerDb().sheetCell.findFirstOrThrow({ where: { columnId: column.id } });
    expect(first.skillVersionId).toBe(skill.currentVersionId);
    await expect(startColumnRun(member, queue, brandId, sheet.id, column.id)).rejects.toMatchObject({
      code: "CONFLICT",
    });

    const v2 = await saveSkillVersion(member, skill.id, { body: "Ask about pricing and integrations first." });
    expect(await estimateColumnRun(member, brandId, sheet.id, column.id)).toMatchObject({ rows: 2 });
    await startColumnRun(member, queue, brandId, sheet.id, column.id);
    await drain();
    expect(
      new Set((await getOwnerDb().sheetCell.findMany({ where: { columnId: column.id } })).map((c) => c.skillVersionId)),
    ).toEqual(new Set([v2.id]));
  });

  it("validates imports and enforces permissions and tenancy", async () => {
    const sheet = await createSheet(member, brandId, { name: "Plain" });
    await expect(importRows(member, brandId, sheet.id, "Unknown\nx")).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(
      addColumn(member, brandId, sheet.id, { kind: "ai", name: "Out", instruction: "Do it now", inputKeys: ["nope"] }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const viewerUser = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewerUser.id, "viewer");
    const viewer = await resolveTenantById(viewerUser.id, org.organizationId);
    await expect(importRows(viewer, brandId, sheet.id, "Item\nx")).rejects.toMatchObject({ code: "FORBIDDEN" });
    const other = await createTenant("Other Org");
    await expect(getSheet(other.ctx, brandId, sheet.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(exportSheet(other.ctx, brandId, sheet.id, "csv")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
