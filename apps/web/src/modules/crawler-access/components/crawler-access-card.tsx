import type { CrawlerAccessCheck } from "@acknowleg/domain/crawler-access";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import type { ActionState } from "@/shared/utilities/action-state";
import { formatDateTime } from "@/shared/utilities/format";
import { CrawlerAccessTable } from "./crawler-access-table";

const OUTCOME_NOTES = {
  found: null,
  not_found: "No robots.txt was found (HTTP 4xx). Compliant crawlers treat this as full access.",
  server_error: "robots.txt returned a server error (HTTP 5xx). Compliant crawlers treat this as no access.",
} as const;

interface CrawlerAccessCardProps {
  check: CrawlerAccessCheck | null;
  runAction: ((prev: ActionState) => Promise<ActionState>) | null;
}

/** Latest robots.txt evaluation for a brand. Directives only: not evidence of crawling, indexing or citation. */
export function CrawlerAccessCard({ check, runAction }: CrawlerAccessCardProps) {
  const inProgress = check?.status === "queued" || check?.status === "running";
  const result = check?.result ?? null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">AI crawler access</CardTitle>
        <CardDescription>
          What this domain&apos;s robots.txt tells AI crawlers about the homepage. It reflects stated directives, not
          observed crawler visits, indexing or citations.
        </CardDescription>
        {runAction ? (
          <CardAction>
            <ActionButton action={runAction} variant="outline" size="sm">
              {check ? "Run again" : "Run check"}
            </ActionButton>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {inProgress ? <AutoRefresh /> : null}
        {!check ? <p className="text-sm text-muted-foreground">No check has been run yet.</p> : null}
        {inProgress ? (
          <p className="text-sm text-muted-foreground" role="status">
            Checking robots.txt…
          </p>
        ) : null}
        {check?.status === "failed" ? (
          <Alert variant="destructive">
            <AlertDescription>The check failed: {check.errorMessage ?? "unknown error"}</AlertDescription>
          </Alert>
        ) : null}
        {result && check?.status === "succeeded" ? (
          <>
            <p className="text-sm text-muted-foreground">
              {result.url} · HTTP {result.httpStatus} · checked {formatDateTime(new Date(result.fetchedAt))} · crawler
              list reviewed {result.crawlersReviewedOn}
            </p>
            {OUTCOME_NOTES[result.outcome] ? (
              <Alert>
                <AlertDescription>{OUTCOME_NOTES[result.outcome]}</AlertDescription>
              </Alert>
            ) : null}
            <CrawlerAccessTable crawlers={result.crawlers} />
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
