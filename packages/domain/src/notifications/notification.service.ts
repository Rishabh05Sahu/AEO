import { isUuid, notFound } from "@acknowleg/core";
import { withTenantUser, type Tx } from "@acknowleg/db";
import type { TenantContext } from "@acknowleg/tenancy";
import { recordWebhookEvent } from "../webhooks/outbox";
import { shouldNotify } from "./alert-preferences";

const LIST_LIMIT = 50;

export interface NewNotification {
  kind: string;
  title: string;
  body: string;
  /** Path relative to the organization, e.g. "brands/<id>/answers/<id>". */
  link: string | null;
  /** Causing event; the same event never notifies the same person twice. */
  sourceId: string;
}

/**
 * Creates one notification per current member who wants this kind of alert for this brand, and
 * queues the same event for the organization's webhook endpoints (API-04, transactional outbox).
 * Runs inside the caller's tenant transaction, so both commit together with the event they report.
 */
export async function notifyMembers(
  tx: Tx,
  organizationId: string,
  notification: NewNotification,
  scope: { brandId: string | null },
): Promise<number> {
  const [members, preferences] = await Promise.all([
    tx.membership.findMany({ where: { organizationId }, select: { userId: true } }),
    tx.notificationPreference.findMany({
      where: { organizationId },
      select: { userId: true, disabledKinds: true, mutedBrandIds: true },
    }),
  ]);
  await recordWebhookEvent(tx, organizationId, { ...notification, type: notification.kind, brandId: scope.brandId });
  const byUser = new Map(preferences.map((preference) => [preference.userId, preference]));
  const recipients = members.filter((member) =>
    shouldNotify(byUser.get(member.userId), notification.kind, scope.brandId),
  );
  if (recipients.length === 0) return 0;
  const created = await tx.notification.createMany({
    data: recipients.map((member) => ({ ...notification, organizationId, userId: member.userId })),
    skipDuplicates: true,
  });
  return created.count;
}

/** The signed-in member's notifications. RLS also requires user_id = app.user_id. */
export async function listNotifications(ctx: TenantContext) {
  return withTenantUser(ctx.organizationId, ctx.userId, (tx) =>
    tx.notification.findMany({
      where: { organizationId: ctx.organizationId, userId: ctx.userId },
      orderBy: { createdAt: "desc" },
      take: LIST_LIMIT,
    }),
  );
}

export async function countUnreadNotifications(ctx: TenantContext): Promise<number> {
  return withTenantUser(ctx.organizationId, ctx.userId, (tx) =>
    tx.notification.count({ where: { organizationId: ctx.organizationId, userId: ctx.userId, readAt: null } }),
  );
}

export async function markNotificationRead(ctx: TenantContext, notificationId: string): Promise<void> {
  if (!isUuid(notificationId)) throw notFound("Notification");
  const updated = await withTenantUser(ctx.organizationId, ctx.userId, (tx) =>
    tx.notification.updateMany({
      where: { id: notificationId, userId: ctx.userId, readAt: null },
      data: { readAt: new Date() },
    }),
  );
  if (updated.count === 0) {
    const exists = await withTenantUser(ctx.organizationId, ctx.userId, (tx) =>
      tx.notification.count({ where: { id: notificationId, userId: ctx.userId } }),
    );
    if (!exists) throw notFound("Notification");
  }
}

export async function markAllNotificationsRead(ctx: TenantContext): Promise<number> {
  const updated = await withTenantUser(ctx.organizationId, ctx.userId, (tx) =>
    tx.notification.updateMany({
      where: { organizationId: ctx.organizationId, userId: ctx.userId, readAt: null },
      data: { readAt: new Date() },
    }),
  );
  return updated.count;
}
