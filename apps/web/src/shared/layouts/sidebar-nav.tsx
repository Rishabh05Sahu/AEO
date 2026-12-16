"use client";

import {
  BarChart3Icon,
  BellIcon,
  BellRingIcon,
  BookOpenIcon,
  BotIcon,
  BriefcaseIcon,
  Building2Icon,
  CreditCardIcon,
  FileTextIcon,
  FolderKanbanIcon,
  GaugeIcon,
  GlobeIcon,
  HomeIcon,
  KeyRoundIcon,
  LightbulbIcon,
  MegaphoneIcon,
  MessageSquareTextIcon,
  ScrollTextIcon,
  SettingsIcon,
  ShieldCheckIcon,
  ShoppingBagIcon,
  SparklesIcon,
  SwordsIcon,
  TableIcon,
  TagIcon,
  TrendingUpIcon,
  UsersIcon,
  WebhookIcon,
  type LucideIcon,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/utilities/cn";
import { isNavItemActive, type NavIcon, type NavItem, type NavSection } from "./nav-items";

export const NAV_ICONS: Record<NavIcon, LucideIcon> = {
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
  settings: SettingsIcon,
  clients: BriefcaseIcon,
  prompts: MessageSquareTextIcon,
  competitors: SwordsIcon,
  shopping: ShoppingBagIcon,
  opportunities: LightbulbIcon,
  website: GlobeIcon,
  facts: ShieldCheckIcon,
  content: FileTextIcon,
  projects: FolderKanbanIcon,
  analyst: SparklesIcon,
  agents: BotIcon,
  sheets: TableIcon,
  revenue: TrendingUpIcon,
  ads: MegaphoneIcon,
};

function NavLink({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const Icon = NAV_ICONS[item.icon];
  const active = isNavItemActive(item, pathname);
  return (
    <Link
      href={item.href as Route}
      title={collapsed ? item.label : undefined}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={cn(
        "group relative flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
        active && "bg-sidebar-accent font-medium text-foreground",
        collapsed && "justify-center px-2",
      )}
    >
      {active ? <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-primary" aria-hidden /> : null}
      <Icon
        className={cn("size-4 shrink-0 text-muted-foreground group-hover:text-foreground", active && "text-primary")}
        aria-hidden
      />
      <span className={cn("truncate", collapsed && "sr-only")}>{item.label}</span>
    </Link>
  );
}

export function SidebarNav({
  sections,
  collapsed,
  label,
  onNavigate,
}: {
  sections: NavSection[];
  collapsed: boolean;
  label: string;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label={label} className="grid gap-4">
      {sections.map((section) => (
        <div key={section.label} className="grid gap-0.5">
          <p
            className={cn(
              "px-2.5 pb-1 text-[11px] font-medium tracking-wider text-muted-foreground/80 uppercase",
              collapsed && "sr-only",
            )}
          >
            {section.label}
          </p>
          {section.items.map((item) => (
            <NavLink key={item.href} item={item} collapsed={collapsed} onNavigate={onNavigate} />
          ))}
        </div>
      ))}
    </nav>
  );
}
