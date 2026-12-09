import type { Tx } from "@statwide/db";
import { roleHasPermission } from "@statwide/tenancy";
import { shouldNotify } from "../notifications/alert-preferences";

export interface LeadAlertRecipient {
  userId: string;
  email: string;
  /** E.164, when the member opted in to WhatsApp alerts. */
  whatsappNumber: string | null;
}

/**
 * Who hears about a new lead (email, WhatsApp): its owner when routed (assigned work, so alert
 * preferences do not apply), otherwise members who may see revenue and keep lead alerts on for
 * this brand.
 */
export async function leadAlertRecipients(
  tx: Tx,
  organizationId: string,
  lead: { brandId: string; assignedUserId: string | null },
): Promise<LeadAlertRecipient[]> {
  const [members, preferences] = await Promise.all([
    tx.membership.findMany({
      where: { organizationId },
      select: { role: true, user: { select: { id: true, email: true } } },
    }),
    tx.notificationPreference.findMany({
      where: { organizationId },
      select: { userId: true, disabledKinds: true, mutedBrandIds: true, whatsappNumber: true },
    }),
  ]);
  const prefs = new Map(preferences.map((p) => [p.userId, p]));
  const canSee = members.filter((m) => roleHasPermission(m.role, "revenue:read"));
  const owner = lead.assignedUserId ? canSee.find((m) => m.user.id === lead.assignedUserId) : undefined;
  const chosen = owner
    ? [owner]
    : canSee.filter((m) => shouldNotify(prefs.get(m.user.id), "lead.captured", lead.brandId));
  return chosen.map((m) => ({
    userId: m.user.id,
    email: m.user.email,
    whatsappNumber: prefs.get(m.user.id)?.whatsappNumber ?? null,
  }));
}
