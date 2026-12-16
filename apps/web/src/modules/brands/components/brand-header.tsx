"use client";

import { ChevronRightIcon, ExternalLinkIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { buildBrandNavigation, isNavItemActive } from "@/shared/layouts/nav-items";
import { BrandAvatar } from "./brand-switcher";

/** Brand name, domain and where you are (group › section); the sections themselves live in the sidebar. */
export function BrandHeader({
  orgSlug,
  brand,
}: {
  orgSlug: string;
  brand: { id: string; name: string; domain: string };
}) {
  const pathname = usePathname();
  const sections = buildBrandNavigation(orgSlug, brand.id);
  const group = sections.find((s) => s.items.some((i) => isNavItemActive(i, pathname)));
  const item = group?.items.find((i) => isNavItemActive(i, pathname));

  return (
    <div className="flex flex-wrap items-center gap-3 border-b pb-5">
      <BrandAvatar brand={brand} className="size-10 rounded-lg text-base" />
      <div className="min-w-0 flex-1">
        {group && item ? (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            {group.label}
            <ChevronRightIcon className="size-3" aria-hidden />
            <span className="text-foreground">{item.label}</span>
          </p>
        ) : null}
        <h1 className="truncate text-2xl font-semibold tracking-tight">{brand.name}</h1>
      </div>
      <a
        href={`https://${brand.domain}`}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-sm text-muted-foreground hover:text-foreground"
      >
        {brand.domain}
        <ExternalLinkIcon className="size-3.5" aria-hidden />
      </a>
    </div>
  );
}
