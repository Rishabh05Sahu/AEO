import { listNotifications } from "@acknowleg/domain/notifications";
import { BellIcon } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { markAllReadAction, openNotificationAction } from "@/modules/notifications/actions";
import { requireTenant } from "@/server/tenant";
import { ActionButton } from "@/shared/components/action-button";
import { EmptyState } from "@/shared/components/empty-state";
import { PageHeader } from "@/shared/components/page-header";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/utilities/cn";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({ params }: PageProps<"/o/[orgSlug]/notifications">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  const notifications = await listNotifications(ctx);
  const hasUnread = notifications.some((n) => !n.readAt);

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Alerts when your brands drop out of, fall in or newly appear in AI answers."
        actions={
          <>
            <Button asChild variant="ghost">
              <Link href={`/o/${orgSlug}/settings/alerts` as Route}>Preferences</Link>
            </Button>
            {hasUnread ? (
              <ActionButton variant="outline" action={markAllReadAction.bind(null, orgSlug)}>
                Mark all as read
              </ActionButton>
            ) : null}
          </>
        }
      />
      {notifications.length === 0 ? (
        <EmptyState
          icon={BellIcon}
          title="No notifications"
          description="You will be notified here when monitoring detects an important change."
        />
      ) : (
        <ul className="divide-y rounded-lg border">
          {notifications.map((notification) => (
            <li
              key={notification.id}
              className={cn("flex items-start justify-between gap-4 p-4", !notification.readAt && "bg-accent/50")}
            >
              <div className="grid gap-1 text-sm">
                <p className="font-medium">
                  {!notification.readAt ? <span className="sr-only">Unread: </span> : null}
                  {notification.title}
                </p>
                <p className="text-muted-foreground">{notification.body}</p>
                <p className="text-xs text-muted-foreground">{formatDateTime(notification.createdAt)}</p>
              </div>
              <ActionButton
                size="sm"
                variant="outline"
                action={openNotificationAction.bind(null, orgSlug, notification.id, notification.link)}
              >
                Open
              </ActionButton>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
