import { getChannelResults, RESULT_PERIODS } from "@acknowleg/domain/results";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { loadBrand } from "@/modules/brands/load-brand";
import { ResultsTable } from "@/modules/revenue/components/results-table";
import { RevenueNav } from "@/modules/revenue/components/revenue-nav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

export const metadata: Metadata = { title: "Results by source" };

export default async function ResultsPage({
  params,
  searchParams,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/revenue/results">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  if (!can(ctx, "revenue:read")) forbidden();
  const data = await getChannelResults(ctx, brand.id, { days: Number((await searchParams).days) || 30 });
  const base = `/o/${orgSlug}/brands/${brand.id}/revenue`;

  return (
    <div className="space-y-6">
      <RevenueNav base={base} current="results" />
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-3 text-base">
            Results by source
            <nav className="flex gap-1 text-sm font-normal" aria-label="Period">
              {RESULT_PERIODS.map((p) => (
                <Link
                  key={p}
                  href={`${base}/results?days=${p}` as Route}
                  aria-current={p === data.days ? "page" : undefined}
                  className="rounded-md border px-2 py-0.5 aria-[current=page]:bg-muted"
                >
                  {p} days
                </Link>
              ))}
            </nav>
          </CardTitle>
          <CardDescription>
            Last {data.days} days: {data.totals.visits.toLocaleString("en-US")} tracked visits,{" "}
            {data.totals.leads.toLocaleString("en-US")} leads, {data.totals.aiLeads.toLocaleString("en-US")} of them
            from AI assistants. A lead counts toward the source of the visit that sent the form; spam is excluded. Ad
            spend comes from imported reports (Ads tab). Paid visits are matched to a platform by utm_source or
            referrer, so tag your ads with utm_source. Costs are shown only in a single currency, never converted.
            {data.visitsCapped ? " Visit counts are capped at 200,000." : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.tracking ? (
            <ResultsTable rows={data.rows} />
          ) : (
            <p className="text-sm text-muted-foreground">Set up the tracking script on the Attribution tab first.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
