import { getChannelResults, RESULT_PERIODS } from "@statwide/domain/results";
import { can } from "@statwide/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { loadBrand } from "@/modules/brands/load-brand";
import { money, ResultsTable } from "@/modules/revenue/components/results-table";
import { Ga4Card } from "@/modules/google/ga4-card";
import { ExportCard } from "@/modules/revenue/components/export-card";
import { enableWooOrdersAction, syncOrdersAction } from "@/modules/revenue/order-actions";
import { ActionButton } from "@/shared/components/action-button";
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
  const query = await searchParams;
  const data = await getChannelResults(ctx, brand.id, { days: Number(query.days) || 30 });
  const notice = {
    ...(typeof query.google === "string" ? { google: query.google } : {}),
    ...(typeof query.reason === "string" ? { reason: query.reason } : {}),
  };
  const base = `/o/${orgSlug}/brands/${brand.id}/revenue`;
  const hasStore = data.storeConnections.length > 0;
  const showOrders = hasStore || data.totals.orders > 0 || data.wooCandidates.length > 0;
  const sum = (m: Record<string, bigint>) =>
    Object.entries(m)
      .map(([c, v]) => money(v, c))
      .join(" + ") || "none";

  return (
    <div className="space-y-6">
      <RevenueNav base={base} current="results" />
      {showOrders ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Store orders from AI assistants</CardTitle>
            <CardDescription>
              Orders from your connected Shopify store or WooCommerce site, credited to the source of the visit that
              placed them (Shopify&apos;s customer journey or WooCommerce order attribution, last visit). Ads shown
              inside an assistant are listed separately, e.g. ChatGPT Ads. Cancelled and test orders are excluded; only
              order number, date, total and source are stored.
              {data.trackerOrders && !hasStore
                ? " Orders here are reported by your website through agp.purchase (no store connected), so the page, not a store, vouches for them."
                : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p aria-label="AI order summary">
              Last {data.days} days: <strong>{data.totals.aiOrders.toLocaleString("en-US")}</strong> of{" "}
              {data.totals.orders.toLocaleString("en-US")} orders came from AI assistants, worth{" "}
              <strong>{sum(data.totals.aiRevenue)}</strong> (all orders: {sum(data.totals.revenue)}).
            </p>
            {can(ctx, "revenue:manage")
              ? data.stores.map((s) => (
                  <ActionButton
                    key={s.id}
                    action={syncOrdersAction.bind(null, orgSlug, brand.id, s.id)}
                    variant="outline"
                  >
                    Sync {s.kind === "wordpress" ? "WooCommerce" : "Shopify"} orders now
                  </ActionButton>
                ))
              : null}
            {can(ctx, "revenue:manage")
              ? data.wooCandidates.map((c) => (
                  <div key={c.id} className="space-y-1">
                    <ActionButton action={enableWooOrdersAction.bind(null, orgSlug, brand.id, c.id)} variant="outline">
                      Connect WooCommerce orders ({c.siteUrl})
                    </ActionButton>
                    <p className="text-muted-foreground">
                      Uses the WordPress connection; its user must be an Administrator or Shop manager. Sources need
                      WooCommerce 8.5 or later with order attribution on (the default).
                    </p>
                  </div>
                ))
              : null}
            {hasStore || data.wooCandidates.length > 0 || data.trackerOrders ? null : (
              <p className="text-muted-foreground">The store was disconnected; reconnect it to keep orders current.</p>
            )}
          </CardContent>
        </Card>
      ) : null}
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
          {data.tracking || showOrders ? (
            <ResultsTable rows={data.rows} showOrders={showOrders} />
          ) : (
            <p className="text-sm text-muted-foreground">Set up the tracking script on the Attribution tab first.</p>
          )}
        </CardContent>
      </Card>
      <Ga4Card ctx={ctx} orgSlug={orgSlug} brandId={brand.id} notice={notice} />
      {can(ctx, "export:read") ? <ExportCard base={base} brandId={brand.id} orgSlug={orgSlug} /> : null}
    </div>
  );
}
