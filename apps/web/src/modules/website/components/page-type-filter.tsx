import { PAGE_TYPE_LABELS, type PageType } from "@acknowleg/domain/website";
import type { Route } from "next";
import Link from "next/link";
import { cn } from "@/shared/utilities/cn";

interface PageTypeFilterProps {
  basePath: string;
  counts: { pageType: PageType; pages: number }[];
  total: number;
  selected: string | undefined;
}

/** Page counts per type; each one filters the list below. */
export function PageTypeFilter({ basePath, counts, total, selected }: PageTypeFilterProps) {
  const options = [
    { key: undefined, label: "All", pages: total },
    ...counts.map((c) => ({ key: c.pageType, label: PAGE_TYPE_LABELS[c.pageType], pages: c.pages })),
  ];
  return (
    <nav aria-label="Filter pages by type" className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = option.key === selected || (!option.key && !counts.some((c) => c.pageType === selected));
        return (
          <Link
            key={option.label}
            href={(option.key ? `${basePath}?type=${option.key}` : basePath) as Route}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-sm text-muted-foreground hover:text-foreground",
              active && "border-primary bg-primary/5 font-medium text-foreground",
            )}
          >
            {option.label} <span className="tabular-nums">{option.pages}</span>
          </Link>
        );
      })}
    </nav>
  );
}
