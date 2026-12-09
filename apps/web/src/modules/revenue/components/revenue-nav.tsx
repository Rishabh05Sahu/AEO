import type { Route } from "next";
import Link from "next/link";

/** Switches between the revenue overview and the captured leads. */
export function RevenueNav({
  base,
  current,
}: {
  base: string;
  current: "conversion" | "overview" | "leads" | "results" | "assistant";
}) {
  const items = [
    { id: "conversion", label: "Conversion", href: `${base}/conversion` },
    { id: "overview", label: "Attribution", href: base },
    { id: "leads", label: "Leads", href: `${base}/leads` },
    { id: "results", label: "Results", href: `${base}/results` },
    { id: "assistant", label: "Assistant", href: `${base}/assistant` },
  ] as const;
  return (
    <nav className="flex flex-wrap gap-1 text-sm" aria-label="Revenue sections">
      {items.map((item) => (
        <Link
          key={item.id}
          href={item.href as Route}
          aria-current={item.id === current ? "page" : undefined}
          className="rounded-md border px-3 py-1 aria-[current=page]:bg-muted aria-[current=page]:font-medium"
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
