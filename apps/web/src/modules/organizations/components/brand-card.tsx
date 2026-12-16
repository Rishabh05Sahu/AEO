import type { AgencyBrandRow } from "@statwide/domain/client-reports";
import { ArrowRightIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { BrandAvatar } from "@/modules/brands/components/brand-switcher";

function nextStep(row: AgencyBrandRow, base: string) {
  if (row.prompts === 0) return { label: "Add the questions your buyers ask", href: `${base}/prompts` };
  if (row.answers === 0) return { label: "Waiting for the first answers", href: `${base}/prompts` };
  return { label: "Open visibility", href: base };
}

/** One brand on the home page: mention rate with a bar, the period's counts and the next step. */
export function BrandCard({ orgSlug, row }: { orgSlug: string; row: AgencyBrandRow }) {
  const base = `/o/${orgSlug}/brands/${row.brandId}`;
  const step = nextStep(row, base);
  const rate = row.mentionRate === null ? null : Math.round(row.mentionRate * 100);
  const figures = [
    { label: "Answers", value: row.answers },
    { label: "AI visits", value: row.aiVisits },
    { label: "AI leads", value: row.aiLeads },
  ];

  return (
    <article className="group flex flex-col rounded-xl border bg-card p-5 shadow-xs transition-shadow hover:shadow-md">
      <div className="flex items-center gap-3">
        <BrandAvatar brand={{ id: row.brandId, name: row.brandName }} className="size-9 rounded-lg text-sm" />
        <h3 className="min-w-0 flex-1 truncate font-semibold">
          <Link href={base as Route} className="hover:underline">
            {row.brandName}
          </Link>
        </h3>
      </div>
      <div className="mt-5">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">Mention rate</span>
          <span className="text-2xl font-semibold tabular-nums">{rate === null ? "—" : `${rate}%`}</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="bg-brand-gradient h-full rounded-full" style={{ width: `${rate ?? 0}%` }} />
        </div>
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-2 border-t pt-4 text-center">
        {figures.map((f) => (
          <div key={f.label}>
            <dt className="text-xs text-muted-foreground">{f.label}</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">{f.value === null ? "—" : f.value.toLocaleString()}</dd>
          </div>
        ))}
      </dl>
      <Link
        href={step.href as Route}
        className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
      >
        {step.label}{" "}
        <ArrowRightIcon className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </article>
  );
}
