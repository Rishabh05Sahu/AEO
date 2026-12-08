"use client";

import { PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/utilities/cn";
import type { NavSection } from "./nav-items";
import { SidebarNav } from "./sidebar-nav";

interface SidebarProps {
  header: ReactNode;
  sections: NavSection[];
}

export function Sidebar({ header, sections }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const Icon = collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon;

  return (
    <aside
      className={cn(
        "sticky top-0 flex h-dvh shrink-0 flex-col gap-6 border-r bg-sidebar p-3 transition-[width]",
        collapsed ? "w-16" : "w-64",
      )}
    >
      <div className={cn(collapsed && "hidden")}>{header}</div>
      <SidebarNav sections={sections} collapsed={collapsed} />
      <Button
        variant="ghost"
        size="icon"
        className="mt-auto self-end"
        onClick={() => setCollapsed((value) => !value)}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
      >
        <Icon aria-hidden />
      </Button>
    </aside>
  );
}
