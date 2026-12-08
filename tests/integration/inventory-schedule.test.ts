import { createLogger } from "@acknowleg/core";
import { withScheduler } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedBrand } from "@acknowleg/db/testing";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import {
  dispatchDueInventories,
  getInventorySchedule,
  getPageInventory,
  setInventorySchedule,
  setWebsiteFetcherOverride,
} from "@acknowleg/domain/website";
import { executeDelivery } from "@acknowleg/jobs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const log = createLogger("test");
const DAY_MS = 86_400_000;
const encode = (text: string) => new TextEncoder().encode(text);
const inventoryRegistration = JOB_REGISTRATIONS.find((r) => r.definition.name === "website.page-inventory")!;

let a: TenantFixture;
let b: TenantFixture;
let brandA: { id: string };
let brandB: { id: string };

beforeEach(async () => {
  await resetDatabase();
  setWebsiteFetcherOverride(async (url) =>
    url.endsWith("/sitemap.xml")
      ? {
          status: 200,
          finalUrl: url,
          body: encode(`<urlset><url><loc>${new URL(url).origin}/pricing</loc></url></urlset>`),
        }
      : { status: 404, finalUrl: url, body: encode("") },
  );
  a = await createTenant("Alpha");
  b = await createTenant("Beta");
  brandA = await seedBrand(a.organizationId, "alpha.com");
  brandB = await seedBrand(b.organizationId, "beta.com");
});

afterEach(() => setWebsiteFetcherOverride(undefined));

describe("setInventorySchedule", () => {
  it("enables, changes and disables automatic refresh", async () => {
    const enabled = await setInventorySchedule(a.ctx, brandA.id, { frequency: "weekly" });
    expect(enabled).toMatchObject({ frequency: "weekly", isEnabled: true });
    const daily = await setInventorySchedule(a.ctx, brandA.id, { frequency: "daily" });
    expect(daily!.nextRunAt).toEqual(enabled!.nextRunAt);
    await setInventorySchedule(a.ctx, brandA.id, { frequency: "off" });
    expect(await getInventorySchedule(a.ctx, brandA.id)).toMatchObject({ isEnabled: false });
  });

  it("enforces permissions, tenancy and valid input", async () => {
    const viewer = { ...a.ctx, role: "viewer" as const };
    await expect(setInventorySchedule(viewer, brandA.id, { frequency: "daily" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await getInventorySchedule(viewer, brandA.id)).toBeNull();
    await expect(setInventorySchedule(a.ctx, brandB.id, { frequency: "daily" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(setInventorySchedule(a.ctx, brandA.id, { frequency: "hourly" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });
});

describe("dispatchDueInventories", () => {
  it("queues one inventory per due brand across organizations and advances each schedule", async () => {
    await setInventorySchedule(a.ctx, brandA.id, { frequency: "daily" });
    await setInventorySchedule(b.ctx, brandB.id, { frequency: "weekly" });
    const queue = recordingQueue();
    const now = new Date(Date.now() + 1000);

    expect(await dispatchDueInventories(queue, log, now)).toEqual({ dispatched: 2 });
    expect(await dispatchDueInventories(queue, log, now)).toEqual({ dispatched: 0 });
    expect(queue.sent.map((e) => e.organizationId).sort()).toEqual([a.organizationId, b.organizationId].sort());

    const schedules = await getOwnerDb().inventorySchedule.findMany({ orderBy: { frequency: "asc" } });
    expect(schedules.map((s) => s.nextRunAt.getTime() - now.getTime())).toEqual([DAY_MS, 7 * DAY_MS]);
    expect(schedules.every((s) => s.lastResult === "Inventory queued")).toBe(true);
    const audit = await getOwnerDb().auditLog.findMany({ where: { action: "website.inventory_requested" } });
    expect(audit.map((row) => [row.actorUserId, row.metadata])).toEqual([
      [null, { source: "schedule" }],
      [null, { source: "schedule" }],
    ]);

    // The queued job builds a real inventory for the right tenant.
    const envelope = queue.sent.find((e) => e.organizationId === a.organizationId)!;
    await executeDelivery(inventoryRegistration, envelope, { retryCount: 0, retryLimit: 1 });
    const inventory = await getPageInventory(a.ctx, brandA.id);
    expect(inventory.pages.map((p) => p.url)).toEqual(["https://alpha.com/pricing"]);
  });

  it("waits one interval before the first refresh when an inventory already exists", async () => {
    await setInventorySchedule(a.ctx, brandA.id, { frequency: "daily" });
    const queue = recordingQueue();
    await dispatchDueInventories(queue, log, new Date(Date.now() + 1000));
    await executeDelivery(inventoryRegistration, queue.sent[0]!, { retryCount: 0, retryLimit: 1 });

    await setInventorySchedule(a.ctx, brandA.id, { frequency: "off" });
    const before = Date.now();
    const resumed = await setInventorySchedule(a.ctx, brandA.id, { frequency: "weekly" });
    expect(resumed!.nextRunAt.getTime()).toBeGreaterThanOrEqual(before + 7 * DAY_MS - 1000);
  });

  it("ignores disabled and not-yet-due schedules", async () => {
    await setInventorySchedule(a.ctx, brandA.id, { frequency: "daily" });
    await setInventorySchedule(a.ctx, brandA.id, { frequency: "off" });
    expect(await dispatchDueInventories(recordingQueue(), log)).toEqual({ dispatched: 0 });
    await setInventorySchedule(a.ctx, brandA.id, { frequency: "daily" });
    expect(await dispatchDueInventories(recordingQueue(), log, new Date(Date.now() - DAY_MS))).toEqual({
      dispatched: 0,
    });
  });

  it("lets the scheduler context read timing rows only, never modify them", async () => {
    await setInventorySchedule(a.ctx, brandA.id, { frequency: "daily" });
    const visible = await withScheduler(async (tx) => ({
      schedules: await tx.inventorySchedule.count(),
      pages: await tx.websitePage.count(),
    }));
    expect(visible).toEqual({ schedules: 1, pages: 0 });
    const updated = await withScheduler((tx) => tx.inventorySchedule.updateMany({ data: { isEnabled: false } }));
    expect(updated.count).toBe(0);
  });
});
