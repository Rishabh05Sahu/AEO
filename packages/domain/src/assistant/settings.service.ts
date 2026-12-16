import { isUuid, notFound } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";
import type { StoredMessage } from "./assistant.service";

export const assistantSettingsSchema = z.object({
  enabled: z.boolean(),
  greeting: z.string().trim().max(200).optional(),
  /** CNV-02: https only; empty clears it. */
  bookingUrl: z
    .union([
      z.literal(""),
      z
        .url()
        .max(500)
        .refine((u) => u.startsWith("https://"), "Use an https:// link"),
    ])
    .optional(),
});

export async function updateAssistantSettings(ctx: TenantContext, brandId: string, raw: unknown) {
  assertPermission(ctx, "revenue:manage");
  const input = parseInput(assistantSettingsSchema, raw);
  if (!isUuid(brandId)) throw notFound("Brand");
  await withTenant(ctx.organizationId, async (tx) => {
    const site = await tx.trackingSite.findFirst({ where: { organizationId: ctx.organizationId, brandId } });
    if (!site) throw notFound("Tracking site");
    await tx.trackingSite.update({
      where: { id: site.id },
      data: {
        assistantEnabled: input.enabled,
        assistantGreeting: input.greeting || null,
        assistantBookingUrl: input.bookingUrl || null,
      },
    });
    await recordAudit(tx, ctx, {
      action: "revenue.assistant_settings",
      targetType: "tracking_site",
      targetId: site.id,
      metadata: { enabled: input.enabled, booking: Boolean(input.bookingUrl) },
    });
  });
}

/** The brand's assistant settings, what it may state, and its recent conversations. */
export async function getAssistantOverview(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "revenue:read");
  if (!isUuid(brandId)) throw notFound("Brand");
  return withTenant(ctx.organizationId, async (tx) => {
    const brand = await tx.brand.findFirst({
      where: { id: brandId, organizationId: ctx.organizationId },
      select: { description: true },
    });
    if (!brand) throw notFound("Brand");
    const site = await tx.trackingSite.findFirst({
      where: { organizationId: ctx.organizationId, brandId },
      select: { assistantEnabled: true, assistantGreeting: true, assistantBookingUrl: true, publicKey: true },
    });
    const [claims, conversations] = await Promise.all([
      tx.brandClaim.count({ where: { brandId, isActive: true } }),
      tx.assistantConversation.findMany({
        where: { brandId },
        orderBy: { updatedAt: "desc" },
        take: 50,
        select: {
          id: true,
          messages: true,
          messageCount: true,
          pageUrl: true,
          createdAt: true,
          lead: { select: { email: true } },
        },
      }),
    ]);
    return {
      site,
      evidenceCount: claims + (brand.description?.trim() ? 1 : 0),
      conversations: conversations.map((c) => ({ ...c, messages: c.messages as unknown as StoredMessage[] })),
    };
  });
}
