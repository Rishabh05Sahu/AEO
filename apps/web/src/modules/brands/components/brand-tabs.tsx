"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/utilities/cn";

const TABS = [
  { label: "Visibility", segment: "" },
  { label: "Prompts", segment: "/prompts" },
  { label: "Competitors", segment: "/competitors" },
  { label: "Website", segment: "/website" },
  { label: "Facts", segment: "/facts" },
  { label: "Content", segment: "/content" },
  { label: "Opportunities", segment: "/opportunities" },
  { label: "Projects", segment: "/projects" },
  { label: "Analyst", segment: "/analyst" },
  { label: "Agents", segment: "/agents" },
  { label: "Sheets", segment: "/sheets" },
  { label: "Ads", segment: "/ads" },
  { label: "Shopping", segment: "/shopping" },
  { label: "Revenue", segment: "/revenue" },
  { label: "Settings", segment: "/settings" },
] as const;

export function BrandTabs({ basePath }: { basePath: string }) {
  const pathname = usePathname();
  const isActive = (segment: string) =>
    segment === ""
      ? pathname === basePath || pathname.startsWith(`${basePath}/answers`)
      : pathname.startsWith(`${basePath}${segment}`);

  return (
    <nav aria-label="Brand sections" className="flex gap-1 overflow-x-auto border-b">
      {TABS.map((tab) => (
        <Link
          key={tab.label}
          href={`${basePath}${tab.segment}` as Route}
          aria-current={isActive(tab.segment) ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground hover:text-foreground",
            isActive(tab.segment) && "border-primary font-medium text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
