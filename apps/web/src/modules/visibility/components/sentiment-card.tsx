import { SENTIMENT_LABELS } from "@acknowleg/answer-engines";
import type { SentimentOverview } from "@acknowleg/domain/visibility";
import type { Route } from "next";
import Link from "next/link";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import type { ActionState } from "@/shared/utilities/action-state";
import { formatDateTime, formatPercent } from "@/shared/utilities/format";
import { SENTIMENT_TEXT, SentimentBadge } from "./sentiment-badge";

interface SentimentCardProps {
  overview: SentimentOverview;
  brandName: string;
  basePath: string;
  backfillAction: ((prev: ActionState) => Promise<ActionState>) | null;
}

/** How answers portray the brand and competitors. Model-estimated, with quoted evidence. */
export function SentimentCard({ overview, brandName, basePath, backfillAction }: SentimentCardProps) {
  const running = overview.latestBackfill?.status === "queued" || overview.latestBackfill?.status === "running";
  const brand = overview.entities.find((e) => e.isBrand);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">How AI describes {brandName}</CardTitle>
        <CardDescription>
          Tone of each answer toward each company it mentions, last {overview.windowDays} days. Model-estimated: each
          label cites the passages of the answer it is based on, and is kept only if those passages are about that
          company.
        </CardDescription>
        {backfillAction && overview.available && overview.unanalyzed > 0 ? (
          <CardAction>
            <ActionButton action={backfillAction} variant="outline" size="sm" disabled={running}>
              Analyze {overview.unanalyzed} earlier answer{overview.unanalyzed === 1 ? "" : "s"}
            </ActionButton>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {running ? <AutoRefresh /> : null}
        {running ? (
          <p className="text-sm text-muted-foreground" role="status">
            Analyzing earlier answers…
          </p>
        ) : null}
        {overview.entities.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {overview.available
              ? "No analyzed answers yet. New answers that mention a tracked company are analyzed automatically."
              : "No AI model is configured to analyze sentiment."}
          </p>
        ) : (
          <Table aria-label="Sentiment by company">
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead className="text-right">Answers</TableHead>
                {SENTIMENT_LABELS.map((label) => (
                  <TableHead key={label} className="text-right">
                    {SENTIMENT_TEXT[label]}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {overview.entities.map((entity) => (
                <TableRow key={entity.entityKey}>
                  <TableCell className="font-medium">
                    {entity.entityName} {entity.isBrand ? <Badge variant="secondary">You</Badge> : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{entity.analyzed}</TableCell>
                  {SENTIMENT_LABELS.map((label) => (
                    <TableCell key={label} className="text-right tabular-nums">
                      {entity.counts[label]}{" "}
                      <span className="text-muted-foreground">
                        ({formatPercent(entity.counts[label] / entity.analyzed)})
                      </span>
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {brand && overview.descriptors.length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">Phrases used about {brandName}</p>
            <ul className="flex flex-wrap gap-2" aria-label={`Phrases used about ${brandName}`}>
              {overview.descriptors.map((d) => (
                <li key={d.phrase}>
                  <Badge variant="outline">
                    {d.phrase} · {d.answers}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {overview.concerns.length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">Negative or mixed portrayals</p>
            <ul className="divide-y rounded-lg border">
              {overview.concerns.map((c) => (
                <li key={c.snapshotId} className="space-y-1 p-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <SentimentBadge label={c.label} />
                    {c.engine} · {formatDateTime(c.collectedAt)} ·{" "}
                    <Link href={`${basePath}/answers/${c.snapshotId}` as Route} className="underline">
                      Open answer
                    </Link>
                  </div>
                  <blockquote className="border-l-2 pl-3 text-sm">“{c.excerpt}”</blockquote>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {overview.sources.length > 0 ? (
          <p className="text-xs text-muted-foreground">Classified by {overview.sources.join("; ")}.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
