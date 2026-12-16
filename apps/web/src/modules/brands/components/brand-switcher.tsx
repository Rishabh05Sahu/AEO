"use client";

import { CheckIcon, ChevronsUpDownIcon, LayoutGridIcon, PlusIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/utilities/cn";

export interface BrandOption {
  id: string;
  name: string;
  domain: string;
}

/** A coloured initial so brands are told apart at a glance (stable per brand id). */
export function BrandAvatar({ brand, className }: { brand: Pick<BrandOption, "id" | "name">; className?: string }) {
  const hue = [...brand.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;
  return (
    <span
      aria-hidden
      className={cn("grid size-7 shrink-0 place-items-center rounded-md text-xs font-semibold text-white", className)}
      style={{ backgroundColor: `oklch(0.6 0.15 ${hue})` }}
    >
      {brand.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function BrandSwitcher({
  orgSlug,
  brands,
  current,
  collapsed,
}: {
  orgSlug: string;
  brands: BrandOption[];
  current: BrandOption;
  collapsed: boolean;
}) {
  const pathname = usePathname();
  // Switching keeps the section the user is in (Prompts stays Prompts), never a sub-page id.
  const section = pathname.split(`/brands/${current.id}`)[1]?.split("/")[1];
  const target = (id: string) => `/o/${orgSlug}/brands/${id}${section ? `/${section}` : ""}` as Route;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Switch brand"
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg border bg-background p-2 text-left shadow-xs transition-colors hover:bg-sidebar-accent",
          collapsed && "justify-center border-transparent p-1 shadow-none",
        )}
      >
        <BrandAvatar brand={current} />
        <span className={cn("min-w-0 flex-1", collapsed && "sr-only")}>
          <span className="block text-[11px] text-muted-foreground">Brand</span>
          <span className="block truncate text-sm font-medium">{current.name}</span>
        </span>
        <ChevronsUpDownIcon className={cn("size-4 opacity-50", collapsed && "hidden")} aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Brands</DropdownMenuLabel>
        {brands.map((brand) => (
          <DropdownMenuItem key={brand.id} asChild>
            <Link href={target(brand.id)}>
              <BrandAvatar brand={brand} className="size-5 text-[10px]" />
              <span className="truncate">{brand.name}</span>
              {brand.id === current.id ? <CheckIcon className="ml-auto" aria-label="Current" /> : null}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={`/o/${orgSlug}/brands` as Route}>
            <LayoutGridIcon aria-hidden /> Manage brands
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/o/${orgSlug}/brands/new` as Route}>
            <PlusIcon aria-hidden /> Add brand
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
