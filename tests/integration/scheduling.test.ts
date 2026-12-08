import { FixtureAdapter, setAnswerEngineOverride } from "@acknowleg/answer-engines";
import { createLogger } from "@acknowleg/core";
import { withScheduler } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedBrand } from "@acknowleg/db/testing";
import { createPrompt } from "@acknowleg/domain/prompts";
import { dispatchDueSchedules, getSchedule, setSchedule } from "@acknowleg/domain/visibility";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const log = createLogger("test");
const DAY_MS = 86_400_000;

let a: TenantFixture;
let b: TenantFixture;
let brandA: { id: string };
let brandB: { id: string };

beforeEach(async () => {
  await resetDatabase();
  setAnswerEngineOverride([new FixtureAdapter()]);
  a = await createTenant("Alpha");
  b = await createTenant("Beta");
  brandA = await seedBrand(a.organizationId, "alpha.com");
  brandB = await seedBrand(b.organizationId, "beta.com");
  await createPrompt(a.ctx, brandA.id, { text: "best alpha tools" });
});

afterEach(() => setAnswerEngineOverride(undefined));

describe("setSchedule", () => {
  it("enables, changes and disables automatic monitoring", async () => {
    const before = Date.now();
    const enabled = await setSchedule(a.ctx, brandA.id, { frequency: "daily" });
    expect(enabled).toMatchObject({ frequency: "daily", isEnabled: true });
    expect(enabled!.nextRunAt.getTime()).toBeGreaterThanOrEqual(before - 1000);

    const weekly = await setSchedule(a.ctx, brandA.id, { frequency: "weekly" });
    expect(weekly!.nextRunAt).toEqual(enabled!.nextRunAt);
    expect((await setSchedule(a.ctx, brandA.id, { frequency: "off" }))?.isEnabled).toBe(false);
    expect(await getSchedule(a.ctx, brandA.id)).toMatchObject({ isEnabled: false });
  });

  it("enforces permissions, tenancy and valid input", async () => {
    await expect(setSchedule({ ...a.ctx, role: "viewer" }, brandA.id, { frequency: "daily" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(setSchedule(a.ctx, brandB.id, { frequency: "daily" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(setSchedule(a.ctx, brandA.id, { frequency: "hourly" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });
});

describe("dispatchDueSchedules", () => {
  it("queues runs for due brands across organizations exactly once and advances the schedule", async () => {
    await createPrompt(b.ctx, brandB.id, { text: "best beta tools" });
    await setSchedule(a.ctx, brandA.id, { frequency: "daily" });
    await setSchedule(b.ctx, brandB.id, { frequency: "weekly" });
    const queue = recordingQueue();
    const now = new Date(Date.now() + 1000);

    expect(await dispatchDueSchedules(queue, log, now)).toEqual({ dispatched: 2 });
    expect(queue.sent.map((e) => e.organizationId).sort()).toEqual([a.organizationId, b.organizationId].sort());

    const schedules = await getOwnerDb().monitoringSchedule.findMany({ orderBy: { frequency: "asc" } });
    expect(schedules.map((s) => s.nextRunAt.getTime() - now.getTime())).toEqual([DAY_MS, 7 * DAY_MS]);
    expect(schedules.every((s) => s.lastResult === "Queued 1 run")).toBe(true);

    expect(await dispatchDueSchedules(queue, log, now)).toEqual({ dispatched: 0 });
    expect(queue.sent).toHaveLength(2);
    const audit = await getOwnerDb().auditLog.findFirstOrThrow({ where: { action: "visibility.runs_requested" } });
    expect(audit.actorUserId).toBeNull();
    expect(audit.metadata).toMatchObject({ source: "schedule" });
  });

  it("records why a brand was skipped and still advances its schedule", async () => {
    await setSchedule(b.ctx, brandB.id, { frequency: "daily" });
    const now = new Date(Date.now() + 1000);
    await dispatchDueSchedules(recordingQueue(), log, now);
    const schedule = await getOwnerDb().monitoringSchedule.findUniqueOrThrow({ where: { brandId: brandB.id } });
    expect(schedule.lastResult).toBe("Skipped: Add at least one active prompt first");
    expect(schedule.nextRunAt.getTime()).toBe(now.getTime() + DAY_MS);
  });

  it("ignores disabled and not-yet-due schedules", async () => {
    await setSchedule(a.ctx, brandA.id, { frequency: "daily" });
    await setSchedule(a.ctx, brandA.id, { frequency: "off" });
    const queue = recordingQueue();
    expect(await dispatchDueSchedules(queue, log)).toEqual({ dispatched: 0 });
    await setSchedule(a.ctx, brandA.id, { frequency: "daily" });
    expect(await dispatchDueSchedules(queue, log, new Date(Date.now() - DAY_MS))).toEqual({ dispatched: 0 });
  });
});

describe("scheduler context", () => {
  it("reads schedule rows across organizations but nothing else, and cannot modify them", async () => {
    await setSchedule(a.ctx, brandA.id, { frequency: "daily" });
    const visible = await withScheduler(async (tx) => ({
      schedules: await tx.monitoringSchedule.count(),
      brands: await tx.brand.count(),
      prompts: await tx.prompt.count(),
      organizations: await tx.organization.count(),
    }));
    expect(visible).toEqual({ schedules: 1, brands: 0, prompts: 0, organizations: 0 });

    const updated = await withScheduler((tx) => tx.monitoringSchedule.updateMany({ data: { isEnabled: false } }));
    expect(updated.count).toBe(0);
  });
});
