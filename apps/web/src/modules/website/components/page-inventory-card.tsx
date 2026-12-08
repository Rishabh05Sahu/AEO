import type { InventorySchedule } from "@acknowleg/db";
import { PAGE_LIST_LIMIT, PAGE_TYPE_LABELS, type PageInventory } from "@acknowleg/domain/website";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { ScheduleForm } from "@/shared/components/schedule-form";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import type { ActionState } from "@/shared/utilities/action-state";
import { formatDateTime } from "@/shared/utilities/format";
import { PageTable } from "./page-table";
import { PageTypeFilter } from "./page-type-filter";

interface PageInventoryCardProps {
  inventory: PageInventory;
  basePath: string;
  selectedType: string | undefined;
  runAction: ((prev: ActionState) => Promise<ActionState>) | null;
  schedule: InventorySchedule | null;
  scheduleAction: ((prev: ActionState, form: FormData) => Promise<ActionState>) | null;
}

/** Pages listed in the brand's XML sitemaps, typed by URL. Sitemaps only: pages are not fetched. */
export function PageInventoryCard({
  inventory,
  basePath,
  selectedType,
  runAction,
  schedule,
  scheduleAction,
}: PageInventoryCardProps) {
  const { latest, current } = inventory;
  const scheduled = schedule?.isEnabled ? schedule : null;
  const inProgress = latest?.status === "queued" || latest?.status === "running";
  const output = current?.output;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Page inventory</CardTitle>
        <CardDescription>
          Pages listed in this domain&apos;s XML sitemaps. Page types are inferred from each URL only; page content is
          not read.
        </CardDescription>
        {runAction ? (
          <CardAction>
            <ActionButton action={runAction} variant="outline" size="sm" disabled={inProgress}>
              {current ? "Refresh inventory" : "Build inventory"}
            </ActionButton>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {scheduleAction || scheduled ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {scheduleAction ? (
              <ScheduleForm
                action={scheduleAction}
                label="Automatic refresh"
                frequency={scheduled?.frequency ?? "off"}
              />
            ) : null}
            {scheduled ? (
              <p className="text-xs text-muted-foreground">
                Next refresh: {formatDateTime(scheduled.nextRunAt)}
                {scheduled.lastRunAt
                  ? ` � Last: ${formatDateTime(scheduled.lastRunAt)} � ${scheduled.lastResult ?? "pending"}`
                  : ""}
              </p>
            ) : null}
          </div>
        ) : null}
        {inProgress ? <AutoRefresh /> : null}
        {inProgress ? (
          <p className="text-sm text-muted-foreground" role="status">
            Reading sitemaps…
          </p>
        ) : null}
        {!latest ? <p className="text-sm text-muted-foreground">No inventory has been built yet.</p> : null}
        {latest?.status === "failed" ? (
          <Alert variant="destructive">
            <AlertDescription>
              The latest inventory failed: {latest.errorMessage ?? "unknown error"}
              {current ? " Showing the previous inventory." : ""}
            </AlertDescription>
          </Alert>
        ) : null}
        {output && current ? (
          <>
            <p className="text-sm text-muted-foreground" role="status">
              {output.pages} pages from {output.files.filter((f) => f.kind === "urlset").length} sitemap files ·{" "}
              {current.finishedAt ? `updated ${formatDateTime(current.finishedAt)}` : "updated"}
              {output.firstInventory ? "" : ` · ${output.newPages} new since the previous inventory`}
              {output.offSite ? ` · ${output.offSite} off-site URLs ignored` : ""}
              {output.usedDefaultLocation ? " · found at /sitemap.xml (not listed in robots.txt)" : ""}
            </p>
            {output.truncated ? (
              <Alert>
                <AlertDescription>
                  This site is larger than the inventory limit, so only part of it is listed.
                </AlertDescription>
              </Alert>
            ) : null}
            <PageTypeFilter
              basePath={basePath}
              counts={inventory.counts}
              total={output.pages}
              selected={selectedType}
            />
            <PageTable pages={inventory.pages} />
            {inventory.matching > PAGE_LIST_LIMIT ? (
              <p className="text-sm text-muted-foreground">
                Showing the first {PAGE_LIST_LIMIT} of {inventory.matching}
                {selectedType ? ` ${PAGE_TYPE_LABELS[selectedType as keyof typeof PAGE_TYPE_LABELS] ?? ""}` : ""} pages.
              </p>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
