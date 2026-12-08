import { withTenant, type MonitoringSchedule } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";

const HOUR_MS = 3_600_000;
const INTERVAL_MS = { daily: 24 * HOUR_MS, weekly: 7 * 24 * HOUR_MS } as const;

export type ScheduleFrequency = keyof typeof INTERVAL_MS;

const setScheduleSchema = z.object({ frequency: z.enum(["off", "daily", "weekly"]) });

export function nextRunAfter(from: Date, frequency: ScheduleFrequency): Date {
  return new Date(from.getTime() + INTERVAL_MS[frequency]);
}

export async function getSchedule(ctx: TenantContext, brandId: string): Promise<MonitoringSchedule | null> {
  assertPermission(ctx, "visibility:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    return tx.monitoringSchedule.findUnique({ where: { brandId } });
  });
}

/** Turns automatic monitoring off, or on at a frequency. Enabling schedules the first run immediately. */
export async function setSchedule(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "visibility:run");
  const { frequency } = parseInput(setScheduleSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const existing = await tx.monitoringSchedule.findUnique({ where: { brandId } });
    let schedule: MonitoringSchedule | null = existing;

    if (frequency === "off") {
      if (existing) schedule = await tx.monitoringSchedule.update({ where: { brandId }, data: { isEnabled: false } });
    } else {
      const startNow = !existing?.isEnabled;
      schedule = await tx.monitoringSchedule.upsert({
        where: { brandId },
        create: { organizationId: ctx.organizationId, brandId, frequency, nextRunAt: new Date() },
        update: { frequency, isEnabled: true, ...(startNow ? { nextRunAt: new Date() } : {}) },
      });
    }
    await recordAudit(tx, ctx, {
      action: "monitoring.schedule_changed",
      targetType: "brand",
      targetId: brandId,
      metadata: { frequency },
    });
    return schedule;
  });
}
