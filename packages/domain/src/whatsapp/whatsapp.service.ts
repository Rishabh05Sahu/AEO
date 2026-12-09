import { validationFailed } from "@statwide/core";
import { encryptSecret, secretsConfigured } from "@statwide/core/secrets";
import { withTenant, withTenantUser } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { parseInput } from "../shared/parse-input";

/** Encryption context of the WhatsApp token: bound to the organization. */
export const whatsappSecretContext = (organizationId: string) => `whatsapp:${organizationId}`;

export const E164 = /^\+[1-9]\d{7,14}$/;

export const whatsappConnectionSchema = z.object({
  phoneNumberId: z
    .string()
    .trim()
    .regex(/^\d{5,30}$/, "The phone number ID is the number Meta shows under API Setup"),
  accessToken: z.string().trim().min(20).max(1000),
  templateName: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{1,512}$/, "Template names use lowercase letters, digits and underscores"),
  templateLanguage: z
    .string()
    .trim()
    .regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, "Use a template language code such as en or en_US")
    .default("en"),
});

/**
 * C2.4: the organization's WhatsApp Business (Cloud API) number. The access token (a system-user
 * token from Meta Business) is encrypted; the template must be an approved utility template with
 * four body variables: brand, headline, name, page.
 */
export async function connectWhatsApp(ctx: TenantContext, raw: unknown): Promise<void> {
  assertPermission(ctx, "integration:manage");
  const input = parseInput(whatsappConnectionSchema, raw);
  if (!secretsConfigured())
    throw validationFailed("Credential storage is not configured on this server (SECRETS_ENCRYPTION_KEY)");
  const data = {
    phoneNumberId: input.phoneNumberId,
    secret: encryptSecret(input.accessToken, whatsappSecretContext(ctx.organizationId)),
    templateName: input.templateName,
    templateLanguage: input.templateLanguage,
    status: "active",
    statusMessage: null,
  };
  await withTenant(ctx.organizationId, async (tx) => {
    const saved = await tx.whatsappConnection.upsert({
      where: { organizationId: ctx.organizationId },
      create: { organizationId: ctx.organizationId, createdById: ctx.userId, ...data },
      update: data,
      select: { id: true },
    });
    await recordAudit(tx, ctx, {
      action: "integration.whatsapp_connected",
      targetType: "whatsapp_connection",
      targetId: saved.id,
      metadata: { phoneNumberId: input.phoneNumberId, template: input.templateName },
    });
  });
}

export async function disconnectWhatsApp(ctx: TenantContext): Promise<void> {
  assertPermission(ctx, "integration:manage");
  await withTenant(ctx.organizationId, async (tx) => {
    const existing = await tx.whatsappConnection.findUnique({ where: { organizationId: ctx.organizationId } });
    if (!existing) return;
    await tx.whatsappConnection.delete({ where: { id: existing.id } });
    await recordAudit(tx, ctx, {
      action: "integration.whatsapp_disconnected",
      targetType: "whatsapp_connection",
      targetId: existing.id,
    });
  });
}

/** Connection status for the settings page (never the token). */
export async function getWhatsApp(ctx: TenantContext) {
  return withTenant(ctx.organizationId, async (tx) => {
    const [connection, mine] = await Promise.all([
      tx.whatsappConnection.findUnique({
        where: { organizationId: ctx.organizationId },
        select: { phoneNumberId: true, templateName: true, templateLanguage: true, status: true, statusMessage: true },
      }),
      tx.notificationPreference.findUnique({
        where: { organizationId_userId: { organizationId: ctx.organizationId, userId: ctx.userId } },
        select: { whatsappNumber: true },
      }),
    ]);
    return { connection, myNumber: mine?.whatsappNumber ?? null };
  });
}

/** The member's own WhatsApp number for lead alerts (opt-in); empty turns WhatsApp alerts off. */
export async function setMyWhatsAppNumber(ctx: TenantContext, raw: unknown): Promise<void> {
  const value = parseInput(z.string().trim().max(20), raw).replace(/[\s()-]/g, "");
  if (value && !E164.test(value)) throw validationFailed("Use the international format, e.g. +919876543210");
  const whatsappNumber = value || null;
  await withTenantUser(ctx.organizationId, ctx.userId, (tx) =>
    tx.notificationPreference.upsert({
      where: { organizationId_userId: { organizationId: ctx.organizationId, userId: ctx.userId } },
      create: { organizationId: ctx.organizationId, userId: ctx.userId, whatsappNumber },
      update: { whatsappNumber },
    }),
  );
}
