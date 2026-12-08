import { withTenant, type InventorySchedule } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { nextRunAfter } from "../visibility/schedule.service";
import { pageInventoryJob } from "./page-inventory.schema";

const setInventoryScheduleSchema = z.object({ frequency: z.enum(["off", "daily", "weekly"]) });

export async function getInventorySchedule(ctx: TenantContext, brandId: string): Promise<InventorySchedule | null> {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    return tx.inventorySchedule.findUnique({ where: { brandId } });
  });
}

/**
 * Turns automatic page-inventory refresh off, or on at a frequency. Enabling runs the first
 * refresh now if the brand has no inventory yet, otherwise one interval later; changing the
 * frequency of an enabled schedule keeps its next run.
 */
export async function setInventorySchedule(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "brand:write");
  const { frequency } = parseInput(setInventoryScheduleSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const existing = await tx.inventorySchedule.findUnique({ where: { brandId } });
    let schedule: InventorySchedule | null = existing;

    if (frequency === "off") {
      if (existing) schedule = await tx.inventorySchedule.update({ where: { brandId }, data: { isEnabled: false } });
    } else {
      const now = new Date();
      const built = await tx.jobRun.count({
        where: {
          organizationId: ctx.organizationId,
          jobName: pageInventoryJob.name,
          status: "succeeded",
          input: { path: ["brandId"], equals: brandId },
        },
      });
      const nextRunAt = built > 0 ? nextRunAfter(now, frequency) : now;
      schedule = await tx.inventorySchedule.upsert({
        where: { brandId },
        create: { organizationId: ctx.organizationId, brandId, frequency, nextRunAt },
        update: { frequency, isEnabled: true, ...(existing?.isEnabled ? {} : { nextRunAt }) },
      });
    }
    await recordAudit(tx, ctx, {
      action: "website.inventory_schedule_changed",
      targetType: "brand",
      targetId: brandId,
      metadata: { frequency },
    });
    return schedule;
  });
}
