import { getConversion } from "@statwide/domain/conversion";
import { RESULT_PERIODS } from "@statwide/domain/results";
import { can } from "@statwide/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { loadBrand } from "@/modules/brands/load-brand";
import { money } from "@/modules/revenue/components/results-table";
import { RevenueNav } from "@/modules/revenue/components/revenue-nav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

export const metadata: Metadata = { title: "Conversion" };

const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(v > 0 && v < 0.1 ? 1 : 0)}%`);
const n = (v: number) => v.toLocaleString("en-US");
const sum = (m: Record<string, bigint>) =>
  Object.entries(m)
    .map(([c, v]) => money(v, c))
    .join(" + ") || "—";

function Step({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="flex-1 rounded-lg border p-3" aria-label={label}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

export default async function ConversionPage({
  params,
  searchParams,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/revenue/conversion">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  if (!can(ctx, "revenue:read") || !can(ctx, "visibility:read")) forbidden();
  const data = await getConversion(ctx, brand.id, { days: Number((await searchParams).days) || 30 });
  const base = `/o/${orgSlug}/brands/${brand.id}/revenue`;
  const t = data.totals;
  const measuring = data.tracking || data.storeConnections.length > 0;

  return (
    <div className="space-y-6">
      <RevenueNav base={base} current="conversion" />
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-3 text-base">
            From AI answers to revenue
            <nav className="flex gap-1 text-sm font-normal" aria-label="Period">
              {RESULT_PERIODS.map((p) => (
                <Link
                  key={p}
                  href={`${base}/conversion?days=${p}` as Route}
                  aria-current={p === data.days ? "page" : undefined}
                  className="rounded-md border px-2 py-0.5 aria-[current=page]:bg-muted"
                >
                  {p} days
                </Link>
              ))}
            </nav>
          </CardTitle>
          <CardDescription>
            Last {data.days} days. Visibility is measured from the AI answers Statwide collected for your prompts;
            visits, leads and orders are measured on your site and store. The two are shown side by side, not combined
            into an estimate.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row" role="list" aria-label="Conversion funnel">
            <Step
              label="Mentioned in AI answers"
              value={pct(t.mentionRate)}
              note={`of ${n(t.answers)} answers collected`}
            />
            <Step label="Visits from AI assistants" value={n(t.visits)} note="organic and in-assistant ads" />
            <Step
              label="Leads and orders"
              value={n(t.leads + t.orders)}
              note={`${n(t.leads)} leads · ${n(t.orders)} orders · ${pct(t.conversionRate)} of visits`}
            />
            <Step label="Revenue from AI" value={sum(t.revenue)} note={`${n(t.won)} deals won · store orders`} />
          </div>
          {!measuring ? (
            <p className="text-sm text-muted-foreground">
              Visits and orders appear once the tracking script is installed (Attribution tab) or a Shopify store is
              connected (Content › Publishing destinations).
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">By AI assistant</CardTitle>
          <CardDescription>
            Ads shown inside an assistant (e.g. ChatGPT Ads) are counted in their own columns. Assistants you do not
            monitor show traffic without visibility numbers.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.assistants.length === 0 ? (
            <p className="text-sm text-muted-foreground">No AI answers, visits or orders in this period.</p>
          ) : (
            <Table aria-label="Conversion by AI assistant">
              <TableHeader>
                <TableRow>
                  <TableHead>Assistant</TableHead>
                  <TableHead className="text-right">Mentioned</TableHead>
                  <TableHead className="text-right">Visits</TableHead>
                  <TableHead className="text-right">Leads</TableHead>
                  <TableHead className="text-right">Orders</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Ad visits</TableHead>
                  <TableHead className="text-right">Ad orders</TableHead>
                  <TableHead className="text-right">Ad revenue</TableHead>
                  <TableHead className="text-right">Conversion</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.assistants.map((a) => (
                  <TableRow key={a.assistant} aria-label={`${a.assistant} conversion`}>
                    <TableCell className="font-medium">{a.assistant}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {a.answers > 0 ? `${pct(a.mentionRate)} of ${n(a.answers)}` : "Not monitored"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{n(a.visits)}</TableCell>
                    <TableCell className="text-right tabular-nums">{n(a.leads)}</TableCell>
                    <TableCell className="text-right tabular-nums">{n(a.orders)}</TableCell>
                    <TableCell className="text-right tabular-nums">{sum(a.revenue)}</TableCell>
                    <TableCell className="text-right tabular-nums">{n(a.adVisits)}</TableCell>
                    <TableCell className="text-right tabular-nums">{n(a.adOrders)}</TableCell>
                    <TableCell className="text-right tabular-nums">{sum(a.adRevenue)}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(a.conversionRate)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Landing pages for AI visitors</CardTitle>
          <CardDescription>
            Where AI assistants send people, and which pages turn those visits into leads and orders. A lead or order
            counts toward the landing page of the visit that produced it. Top 20 pages, query strings removed.
            {data.landingCapped ? " Visit counts are capped at 100,000." : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.landingPages.length === 0 ? (
            <p className="text-sm text-muted-foreground">No AI visits, leads or orders in this period.</p>
          ) : (
            <Table aria-label="Landing pages for AI visitors">
              <TableHeader>
                <TableRow>
                  <TableHead>Page</TableHead>
                  <TableHead className="text-right">AI visits</TableHead>
                  <TableHead className="text-right">Leads</TableHead>
                  <TableHead className="text-right">Orders</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Conversion</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.landingPages.map((p) => (
                  <TableRow key={p.path} aria-label={`Landing page ${p.path}`}>
                    <TableCell className="max-w-96 truncate font-mono text-xs">{p.path}</TableCell>
                    <TableCell className="text-right tabular-nums">{n(p.visits)}</TableCell>
                    <TableCell className="text-right tabular-nums">{n(p.leads)}</TableCell>
                    <TableCell className="text-right tabular-nums">{n(p.orders)}</TableCell>
                    <TableCell className="text-right tabular-nums">{sum(p.revenue)}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(p.conversionRate)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
