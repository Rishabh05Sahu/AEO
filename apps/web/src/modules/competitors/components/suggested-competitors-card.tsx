import type { getCompetitorSuggestions } from "@acknowleg/domain/competitors";
import type { Route } from "next";
import Link from "next/link";
import {
  discoverCompetitorsAction,
  dismissSuggestionAction,
  trackSuggestionAction,
} from "@/modules/competitors/discovery-actions";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

type Data = Awaited<ReturnType<typeof getCompetitorSuggestions>>;
type Suggestion = Data["suggestions"][number];

interface SuggestedCompetitorsCardProps {
  orgSlug: string;
  brandId: string;
  data: Data;
  canWrite: boolean;
}

function SuggestionItem({
  s,
  orgSlug,
  brandId,
  canWrite,
}: {
  s: Suggestion;
  orgSlug: string;
  brandId: string;
  canWrite: boolean;
}) {
  return (
    <li className="space-y-1.5 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{s.name}</span>
          <span className="text-xs text-muted-foreground">
            named in {s.answers} answer{s.answers === 1 ? "" : "s"} · {s.engines.join(", ")}
          </span>
        </div>
        {canWrite ? (
          <div className="flex gap-2">
            <ActionButton size="sm" action={trackSuggestionAction.bind(null, orgSlug, brandId, s.key, s.name)}>
              Track
            </ActionButton>
            <ActionButton
              size="sm"
              variant="outline"
              action={dismissSuggestionAction.bind(null, orgSlug, brandId, s.key, s.name)}
            >
              Dismiss
            </ActionButton>
          </div>
        ) : null}
      </div>
      <blockquote className="border-l-2 pl-3 text-sm text-muted-foreground">
        “{s.excerpt}”{" "}
        <Link href={`/o/${orgSlug}/brands/${brandId}/answers/${s.snapshotId}` as Route} className="underline">
          Open answer
        </Link>
      </blockquote>
    </li>
  );
}

/** Companies AI answers name that are not tracked yet; people decide whether to track them. */
export function SuggestedCompetitorsCard({ orgSlug, brandId, data, canWrite }: SuggestedCompetitorsCardProps) {
  const running = data.latest?.status === "queued" || data.latest?.status === "running";
  const likely = data.suggestions.filter((s) => s.likelyCompetitor);
  const other = data.suggestions.filter((s) => !s.likelyCompetitor);
  const unscanned = data.totalAnswers - data.scannedAnswers;
  const item = (s: Suggestion) => (
    <SuggestionItem key={s.key} s={s} orgSlug={orgSlug} brandId={brandId} canWrite={canWrite} />
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Suggested competitors</CardTitle>
        <CardDescription>
          Companies named in your AI answers from the last {data.windowDays} days that you do not track. Answer counts
          are measured; &quot;likely competitor&quot; is an AI estimate of whether the answer presents it as an
          alternative.
        </CardDescription>
        {canWrite && data.available && unscanned > 0 ? (
          <CardAction>
            <ActionButton
              action={discoverCompetitorsAction.bind(null, orgSlug, brandId)}
              variant="outline"
              size="sm"
              disabled={running}
            >
              Scan {unscanned} answer{unscanned === 1 ? "" : "s"}
            </ActionButton>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {running ? <AutoRefresh /> : null}
        <p className="text-sm text-muted-foreground" role="status">
          {running ? "Scanning answers… " : ""}
          {data.scannedAnswers} of {data.totalAnswers} answers scanned.
          {data.available ? "" : " No AI model is configured to find competitors."}
        </p>
        {likely.length > 0 ? (
          <ul className="divide-y rounded-lg border" aria-label="Likely competitors">
            {likely.map(item)}
          </ul>
        ) : data.scannedAnswers > 0 ? (
          <p className="text-sm text-muted-foreground">No likely competitors found in the scanned answers.</p>
        ) : null}
        {other.length > 0 ? (
          <details className="rounded-lg border">
            <summary className="cursor-pointer p-3 text-sm">
              <Badge variant="outline">{other.length}</Badge> other tools named (complementary or general)
            </summary>
            <ul className="divide-y border-t" aria-label="Other tools named">
              {other.map(item)}
            </ul>
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}
