"use client";

import { MenuIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, PlusIcon, XIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { BrandSwitcher, type BrandOption } from "@/modules/brands/components/brand-switcher";
import { LogoMark } from "@/shared/components/logo";
import { Button } from "@/shared/components/ui/button";
import { brandIdFromPath, buildBrandNavigation, type NavSection } from "@/shared/layouts/nav-items";
import { SidebarNav } from "@/shared/layouts/sidebar-nav";
import { cn } from "@/shared/utilities/cn";

interface AppShellProps {
  orgSlug: string;
  orgSwitcher: ReactNode;
  brands: BrandOption[];
  workspace: NavSection[];
  topbar: ReactNode;
  children: ReactNode;
}

/**
 * The signed-in frame: a sidebar with the brand in focus and its sections grouped by job, the
 * workspace links below, and a top bar. Below `lg` the sidebar is a slide-over drawer.
 */
export function AppShell({ orgSlug, orgSwitcher, brands, workspace, topbar, children }: AppShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  // The brand in the URL, else the first brand, so the product sections are always one click away.
  const urlBrand = brandIdFromPath(pathname);
  const current = brands.find((b) => b.id === urlBrand) ?? brands[0] ?? null;

  const sidebar = (mobile: boolean) => {
    const mini = collapsed && !mobile;
    return (
      <div className="flex h-full flex-col gap-4 p-3">
        <div className={cn("flex items-center gap-2", mini && "flex-col")}>
          <Link href={`/o/${orgSlug}` as Route} aria-label="Statwide home" className="shrink-0">
            <LogoMark />
          </Link>
          <div className={cn("min-w-0 flex-1", mini && "hidden")}>{orgSwitcher}</div>
          {mobile ? (
            <Button variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="Close menu">
              <XIcon aria-hidden />
            </Button>
          ) : null}
        </div>
        {current ? (
          <BrandSwitcher orgSlug={orgSlug} brands={brands} current={current} collapsed={mini} />
        ) : (
          <Button asChild variant="outline" className={cn("justify-start", mini && "justify-center px-0")}>
            <Link href={`/o/${orgSlug}/brands/new` as Route}>
              <PlusIcon aria-hidden /> <span className={cn(mini && "sr-only")}>Add a brand</span>
            </Link>
          </Button>
        )}
        <div className="-mx-1 flex-1 space-y-5 overflow-y-auto px-1">
          {current ? (
            <SidebarNav
              label="Brand"
              sections={buildBrandNavigation(orgSlug, current.id)}
              collapsed={mini}
              onNavigate={() => setOpen(false)}
            />
          ) : null}
          <div className="border-t border-sidebar-border pt-4">
            <SidebarNav label="Main" sections={workspace} collapsed={mini} onNavigate={() => setOpen(false)} />
          </div>
        </div>
        {mobile ? null : (
          <Button
            variant="ghost"
            size="icon"
            className="self-end"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
          >
            {collapsed ? <PanelLeftOpenIcon aria-hidden /> : <PanelLeftCloseIcon aria-hidden />}
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-dvh bg-background">
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 border-r border-sidebar-border bg-sidebar transition-[width] lg:block",
          collapsed ? "w-[68px]" : "w-64",
        )}
      >
        {sidebar(false)}
      </aside>
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button
            type="button"
            className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r bg-sidebar shadow-xl">
            {sidebar(true)}
          </aside>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur lg:px-8">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            <MenuIcon aria-hidden />
          </Button>
          {topbar}
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
