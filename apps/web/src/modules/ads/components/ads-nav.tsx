"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";

const SECTIONS = [
  { label: "Campaigns", segment: "" },
  { label: "Competitor ads", segment: "/competitors" },
  { label: "AI ad copy", segment: "/creatives" },
] as const;

/** Sub-navigation inside the Ads tab. */
export function AdsNav({ base }: { base: string }) {
  const pathname = usePathname();
  const current =
    SECTIONS.slice(1).find((s) => pathname === `${base}${s.segment}` || pathname.startsWith(`${base}${s.segment}/`))
      ?.segment ?? "";
  return (
    <nav className="flex flex-wrap gap-1 border-b pb-2" aria-label="Ads sections">
      {SECTIONS.map((s) => (
        <Link
          key={s.segment}
          href={`${base}${s.segment}` as Route}
          aria-current={s.segment === current ? "page" : undefined}
          className="rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground"
        >
          {s.label}
        </Link>
      ))}
    </nav>
  );
}
