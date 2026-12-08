import { validationFailed } from "@acknowleg/core";
import { withTenantUser } from "@acknowleg/db";
import type { TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { parseInput } from "../shared/parse-input";
import { ALERT_KINDS, DEFAULT_PREFERENCES, type AlertPreferences } from "./alert-preferences";

const kindValues = ALERT_KINDS.map((alert) => alert.kind) as [string, ...string[]];

const updatePreferencesSchema = z.object({
  disabledKinds: z.array(z.enum(kindValues)).transform((kinds) => [...new Set(kinds)]),
  mutedBrandIds: z.array(z.uuid()).transform((ids) => [...new Set(ids)]),
});

/** The signed-in member's alert preferences in this organization (defaults when never saved). */
export async function getMyAlertPreferences(ctx: TenantContext): Promise<AlertPreferences> {
  const row = await withTenantUser(ctx.organizationId, ctx.userId, (tx) =>
    tx.notificationPreference.findUnique({
      where: { organizationId_userId: { organizationId: ctx.organizationId, userId: ctx.userId } },
      select: { disabledKinds: true, mutedBrandIds: true },
    }),
  );
  return row ?? DEFAULT_PREFERENCES;
}

/** Replaces the member's own preferences. Muted brands must belong to this organization. */
export async function updateMyAlertPreferences(ctx: TenantContext, input: unknown): Promise<AlertPreferences> {
  const data = parseInput(updatePreferencesSchema, input);
  return withTenantUser(ctx.organizationId, ctx.userId, async (tx) => {
    const known = await tx.brand.count({
      where: { organizationId: ctx.organizationId, id: { in: data.mutedBrandIds } },
    });
    if (known !== data.mutedBrandIds.length) throw validationFailed("Unknown brand in muted brands");
    return tx.notificationPreference.upsert({
      where: { organizationId_userId: { organizationId: ctx.organizationId, userId: ctx.userId } },
      create: { organizationId: ctx.organizationId, userId: ctx.userId, ...data },
      update: data,
      select: { disabledKinds: true, mutedBrandIds: true },
    });
  });
}
