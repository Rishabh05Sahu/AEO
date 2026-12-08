import { BellIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Button } from "@/shared/components/ui/button";

const MAX_BADGE = 9;

/** Header bell with the signed-in member's unread count. */
export function NotificationBell({ orgSlug, unread }: { orgSlug: string; unread: number }) {
  const label = unread ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <Button asChild variant="ghost" size="icon" className="relative">
      <Link href={`/o/${orgSlug}/notifications` as Route} aria-label={label} title={label}>
        <BellIcon aria-hidden />
        {unread ? (
          <span className="absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-medium text-white">
            {unread > MAX_BADGE ? `${MAX_BADGE}+` : unread}
          </span>
        ) : null}
      </Link>
    </Button>
  );
}
