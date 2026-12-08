"use client";

import {
  KeyRoundIcon,
  BarChart3Icon,
  BellIcon,
  BellRingIcon,
  BookOpenIcon,
  CreditCardIcon,
  Building2Icon,
  GaugeIcon,
  HomeIcon,
  ScrollTextIcon,
  TagIcon,
  UsersIcon,
  WebhookIcon,
  type LucideIcon,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/utilities/cn";
import type { NavIcon, NavItem, NavSection } from "./nav-items";

const ICONS: Record<NavIcon, LucideIcon> = {
  home: HomeIcon,
  notifications: BellIcon,
  visibility: BarChart3Icon,
  usage: GaugeIcon,
  alerts: BellRingIcon,
  brands: TagIcon,
  team: UsersIcon,
  organization: Building2Icon,
  audit: ScrollTextIcon,
  skills: BookOpenIcon,
  keys: KeyRoundIcon,
  webhooks: WebhookIcon,
  billing: CreditCardIcon,
};

export function SidebarNav({ sections, collapsed }: { sections: NavSection[]; collapsed: boolean }) {
  const pathname = usePathname();
  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);

  return (
    <nav aria-label="Main" className="grid gap-5">
      {sections.map((section) => (
        <div key={section.label} className="grid gap-1">
          <p className={cn("px-3 text-xs font-medium text-muted-foreground uppercase", collapsed && "sr-only")}>
            {section.label}
          </p>
          {section.items.map((item) => {
            const Icon = ICONS[item.icon];
            return (
              <Link
                key={item.href}
                href={item.href as Route}
                title={collapsed ? item.label : undefined}
                aria-current={isActive(item) ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent",
                  isActive(item) && "bg-sidebar-accent font-medium text-foreground",
                  collapsed && "justify-center px-2",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className={cn(collapsed && "sr-only")}>{item.label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
