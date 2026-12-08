import { listOpportunities } from "@acknowleg/domain/opportunities";
import { can } from "@acknowleg/tenancy";
import type { Metadata } from "next";
import { loadBrand } from "@/modules/brands/load-brand";
import { detectAction } from "@/modules/planning/actions";
import { OpportunityList } from "@/modules/planning/components/opportunity-list";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Opportunities" };

export default async function OpportunitiesPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/opportunities">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const { opportunities, lastRun } = await listOpportunities(ctx, brand.id);
  const canWrite = can(ctx, "project:write");
  const running = lastRun?.status === "queued" || lastRun?.status === "running";
  const active = opportunities.filter((o) => o.status === "open" || o.status === "snoozed");
  const closed = opportunities.filter((o) => o.status !== "open" && o.status !== "snoozed");

  return (
    <div className="space-y-6">
      {running ? <AutoRefresh /> : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Opportunities ({active.length})</CardTitle>
          <CardDescription>
            Found by rules over your stored answers, citations, pages, claims and crawler checks; each shows the rule
            and the numbers that triggered it. Scores (0–100) follow a documented formula per type. Detection runs daily
            for brands with scheduled monitoring.
            {lastRun
              ? ` Last run ${formatDateTime(lastRun.finishedAt ?? lastRun.createdAt)} (${lastRun.status}).`
              : " Not run yet."}
          </CardDescription>
          {canWrite ? (
            <CardAction>
              <ActionButton
                size="sm"
                variant="outline"
                disabled={running}
                action={detectAction.bind(null, orgSlug, brand.id)}
              >
                Find opportunities now
              </ActionButton>
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          <OpportunityList orgSlug={orgSlug} brandId={brand.id} opportunities={active} canWrite={canWrite} />
        </CardContent>
      </Card>
      {closed.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Converted, dismissed and resolved ({closed.length})</CardTitle>
            <CardDescription>Resolved means the condition is no longer detected.</CardDescription>
          </CardHeader>
          <CardContent>
            <OpportunityList orgSlug={orgSlug} brandId={brand.id} opportunities={closed} canWrite={canWrite} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
