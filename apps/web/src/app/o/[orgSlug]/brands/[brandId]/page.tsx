import { listCompetitors } from "@acknowleg/domain/competitors";
import { listPrompts } from "@acknowleg/domain/prompts";
import {
  getSchedule,
  getSentimentOverview,
  getVisibilityOverview,
  listAvailableEngines,
  listRecentChanges,
  listRecentRuns,
} from "@acknowleg/domain/visibility";
import { can } from "@acknowleg/tenancy";
import type { Metadata } from "next";
import { loadBrand } from "@/modules/brands/load-brand";
import { analyzeSentimentAction, runMonitoringAction, setScheduleAction } from "@/modules/visibility/actions";
import { ChangeFeed } from "@/modules/visibility/components/change-feed";
import { GettingStarted } from "@/modules/visibility/components/getting-started";
import { MonitoringControls } from "@/modules/visibility/components/monitoring-controls";
import { RecentRunsTable } from "@/modules/visibility/components/recent-runs-table";
import { SentimentCard } from "@/modules/visibility/components/sentiment-card";
import { VisibilityResults } from "@/modules/visibility/components/visibility-results";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

export const metadata: Metadata = { title: "AI visibility" };

export default async function BrandVisibilityPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const [overview, runs, competitors, prompts, schedule, changes, sentiment] = await Promise.all([
    getVisibilityOverview(ctx, brand.id),
    listRecentRuns(ctx, brand.id),
    listCompetitors(ctx, brand.id),
    listPrompts(ctx, brand.id),
    getSchedule(ctx, brand.id),
    listRecentChanges(ctx, brand.id),
    getSentimentOverview(ctx, brand.id),
  ]);
  const engines = listAvailableEngines();
  const activePrompts = prompts.filter((prompt) => prompt.isActive).length;
  const basePath = `/o/${orgSlug}/brands/${brand.id}`;
  const canRun = can(ctx, "visibility:run");
  const ready = engines.length > 0 && activePrompts > 0;
  // The overview and the runs list are separate reads; a run can finish between them. Keep
  // refreshing while either still shows work in progress, so the page never stalls on "running".
  const unfinishedRuns = runs.filter((run) => run.status === "queued" || run.status === "running").length;
  const pendingRuns = Math.max(overview.pendingRuns, unfinishedRuns);
  const engineNames = engines.length ? engines.map((engine) => engine.label).join(", ") : "no answer engine configured";

  return (
    <div className="space-y-6">
      <MonitoringControls
        summary={`Last ${overview.windowDays} days · ${activePrompts} active prompt${activePrompts === 1 ? "" : "s"} · ${engineNames}`}
        pendingRuns={pendingRuns}
        schedule={schedule}
        runAction={canRun && ready ? runMonitoringAction.bind(null, orgSlug, brand.id) : null}
        scheduleAction={canRun && ready ? setScheduleAction.bind(null, orgSlug, brand.id) : null}
      />

      {overview.totalAnswers === 0 ? (
        <GettingStarted
          basePath={basePath}
          competitorCount={competitors.length}
          activePromptCount={activePrompts}
          engineCount={engines.length}
        />
      ) : (
        <VisibilityResults overview={overview} />
      )}

      {overview.totalAnswers > 0 ? (
        <SentimentCard
          overview={sentiment}
          brandName={brand.name}
          basePath={basePath}
          backfillAction={canRun ? analyzeSentimentAction.bind(null, orgSlug, brand.id) : null}
        />
      ) : null}

      {overview.totalAnswers > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">What changed</CardTitle>
            <CardDescription>
              Differences from the previous answer to the same prompt by the same engine.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChangeFeed changes={changes} brandName={brand.name} basePath={basePath} />
          </CardContent>
        </Card>
      ) : null}

      {runs.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent answers</CardTitle>
            <CardDescription>Open an answer to see the full text, mentions and cited sources.</CardDescription>
          </CardHeader>
          <CardContent>
            <RecentRunsTable runs={runs} basePath={basePath} />
          </CardContent>
        </Card>
      ) : null}

      {engines.map((engine) => (
        <p key={engine.engine} className="text-xs text-muted-foreground">
          {engine.label}: {engine.provenanceNote}
        </p>
      ))}
    </div>
  );
}
