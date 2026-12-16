import { getRevenue, PERIODS } from "@statwide/domain/revenue";
import { can } from "@statwide/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { loadBrand } from "@/modules/brands/load-brand";
import { recalculateAction } from "@/modules/revenue/actions";
import { DealJourneys } from "@/modules/revenue/components/deal-journeys";
import { FunnelTable } from "@/modules/revenue/components/funnel-table";
import { CrmOAuthCards } from "@/modules/revenue/components/crm-oauth-card";
import { HubSpotCard } from "@/modules/revenue/components/hubspot-card";
import { RevenueNav } from "@/modules/revenue/components/revenue-nav";
import { CreateSiteCard, CrmImportCard, TrackingCard } from "@/modules/revenue/components/setup-cards";
import { ContributionTable, TrafficTables } from "@/modules/revenue/components/traffic-tables";
import { ActionButton } from "@/shared/components/action-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

export const metadata: Metadata = { title: "Revenue" };

export default async function RevenuePage({
  params,
  searchParams,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/revenue">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  if (!can(ctx, "revenue:read")) forbidden();
  const query = await searchParams;
  const days = Number(query.days) || 90;
  const hubspotResult = typeof query.hubspot === "string" ? query.hubspot : null;
  const hubspotReason = typeof query.reason === "string" ? query.reason : null;
  const data = await getRevenue(ctx, brand.id, { days });
  const canManage = can(ctx, "revenue:manage");
  const base = `/o/${orgSlug}/brands/${brand.id}/revenue`;
  const appUrl = (process.env.APP_URL ?? "").replace(/\/$/, "");

  if (!data.site) {
    return canManage ? (
      <CreateSiteCard orgSlug={orgSlug} brandId={brand.id} domain={brand.domain ?? ""} />
    ) : (
      <p className="text-sm text-muted-foreground">An admin needs to set up revenue tracking for this brand.</p>
    );
  }

  return (
    <div className="space-y-6">
      <RevenueNav base={base} current="overview" />
      {hubspotResult === "connected" ? (
        <p className="rounded-md border border-emerald-500 p-3 text-sm" role="status">
          HubSpot connected. Contacts and deals are syncing; attribution updates when the sync finishes.
        </p>
      ) : null}
      {hubspotResult === "failed" ? (
        <p className="rounded-md border border-red-500 p-3 text-sm" role="alert">
          HubSpot was not connected: {hubspotReason ?? "the connection could not be verified"}.
        </p>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-3 text-base">
            AI-sourced revenue
            <nav className="flex gap-1 text-sm font-normal" aria-label="Period">
              {PERIODS.map((p) => (
                <Link
                  key={p}
                  href={`${base}?days=${p}` as Route}
                  aria-current={p === data.days ? "page" : undefined}
                  className="rounded-md border px-2 py-0.5 aria-[current=page]:bg-muted"
                >
                  {p} days
                </Link>
              ))}
            </nav>
          </CardTitle>
          <CardDescription>
            Leads created in the last {data.days} days, by how an AI assistant contributed (model {data.model}, lookback{" "}
            {data.site.lookbackDays} days, referrer rules {data.rulesVersion}). <strong>Direct</strong>: the visit that
            converted came from an AI assistant. <strong>Assisted</strong>: an earlier tracked visit did.{" "}
            <strong>Influenced</strong>: nothing tracked, but the lead said an assistant sent them. Classes are not
            added together. Visits from Google AI Overviews arrive as Google search and cannot be told apart.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <FunnelTable byClass={data.funnel.byClass} all={data.funnel.all} />
          {canManage ? (
            <ActionButton action={recalculateAction.bind(null, orgSlug, brand.id)} variant="outline">
              Recalculate
            </ActionButton>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">AI traffic</CardTitle>
          <CardDescription>
            {data.tracking.sessions.toLocaleString("en-US")} tracked visits in the period;{" "}
            {data.tracking.aiVisitors.toLocaleString("en-US")} visitors arrived from an AI assistant.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TrafficTables tracking={data.tracking} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Contribution</CardTitle>
          <CardDescription>
            Landing pages and assistants behind direct and assisted leads. Prompt-level contribution is not measured.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.contribution.length ? (
            <ContributionTable rows={data.contribution} />
          ) : (
            <p className="text-sm text-muted-foreground">No attributed leads yet.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Attributed deals</CardTitle>
          <CardDescription>
            The most recent deals from AI-attributed leads, with the visits before each lead.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DealJourneys deals={data.deals} />
        </CardContent>
      </Card>

      <TrackingCard
        orgSlug={orgSlug}
        brandId={brand.id}
        site={data.site}
        appUrl={appUrl}
        lastEventAt={data.tracking.lastEventAt}
        canManage={canManage}
      />
      {canManage ? <HubSpotCard orgSlug={orgSlug} brandId={brand.id} crm={data.crm} /> : null}
      {canManage ? <CrmOAuthCards orgSlug={orgSlug} brandId={brand.id} rows={data.crm.oauth} /> : null}
      {canManage ? <CrmImportCard orgSlug={orgSlug} brandId={brand.id} imports={data.imports} /> : null}
    </div>
  );
}
