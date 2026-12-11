import { languageLabel } from "@statwide/domain/languages";
import type { PromptDiscovery } from "@statwide/domain/prompts";
import { acceptSuggestionAction, dismissSuggestionAction, requestSuggestionsAction } from "../discovery-actions";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { SuggestPromptsForm } from "./suggest-prompts-form";

const INTENT_LABELS: Record<string, string> = {
  category: "Category",
  problem: "Problem",
  use_case: "Use case",
  comparison: "Comparison",
  alternatives: "Alternatives",
};

interface PromptDiscoveryCardProps {
  orgSlug: string;
  brandId: string;
  defaultCategory: string;
  discovery: PromptDiscovery;
  canWrite: boolean;
}

/** AI-suggested buyer questions awaiting review. Suggestions are model output, not demand data. */
export function PromptDiscoveryCard({
  orgSlug,
  brandId,
  defaultCategory,
  discovery,
  canWrite,
}: PromptDiscoveryCardProps) {
  const { latest, pending } = discovery;
  const inProgress = latest?.status === "queued" || latest?.status === "running";
  if (!discovery.available && pending.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Suggested prompts</CardTitle>
        <CardDescription>
          An AI model proposes questions buyers might ask, without naming your brand. They are suggestions to review,
          not search-volume or demand data.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {inProgress ? <AutoRefresh /> : null}
        {canWrite && discovery.available ? (
          <SuggestPromptsForm
            action={requestSuggestionsAction.bind(null, orgSlug, brandId)}
            defaultCategory={defaultCategory}
            disabled={inProgress}
          />
        ) : null}
        {inProgress ? (
          <p className="text-sm text-muted-foreground" role="status">
            Generating suggestions…
          </p>
        ) : null}
        {latest?.status === "failed" ? (
          <Alert variant="destructive">
            <AlertDescription>Suggestions failed: {latest.errorMessage ?? "unknown error"}</AlertDescription>
          </Alert>
        ) : null}
        {latest?.status === "succeeded" && latest.output ? (
          <p className="text-sm text-muted-foreground" role="status">
            Last run: {latest.output.added} new of {latest.output.proposed} proposed by {latest.output.model}
            {skippedNote(latest.output.skipped)}
          </p>
        ) : null}
        {pending.length > 0 ? (
          <ul className="divide-y rounded-lg border" aria-label="Suggestions to review">
            {pending.map((suggestion) => (
              <li key={suggestion.id} className="flex flex-col gap-3 p-3 md:flex-row md:items-start md:justify-between">
                <div className="space-y-1">
                  <p className="text-sm font-medium">{suggestion.text}</p>
                  <p className="text-xs text-muted-foreground">{suggestion.rationale}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">{INTENT_LABELS[suggestion.intent] ?? suggestion.intent}</Badge>
                    <Badge variant="outline">
                      {suggestion.country} · {languageLabel(suggestion.language)}
                    </Badge>
                    <Badge variant="outline">
                      {suggestion.engine === "fixture" ? "Synthetic test data" : `AI-suggested · ${suggestion.model}`}
                    </Badge>
                  </div>
                </div>
                {canWrite ? (
                  <div className="flex shrink-0 gap-2">
                    <ActionButton size="sm" action={acceptSuggestionAction.bind(null, orgSlug, brandId, suggestion.id)}>
                      Add prompt
                    </ActionButton>
                    <ActionButton
                      size="sm"
                      variant="outline"
                      action={dismissSuggestionAction.bind(null, orgSlug, brandId, suggestion.id)}
                    >
                      Dismiss
                    </ActionButton>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

function skippedNote(skipped: { duplicate: number; branded: number; invalid: number }): string {
  const parts = [
    skipped.duplicate ? `${skipped.duplicate} already tracked or reviewed` : null,
    skipped.branded ? `${skipped.branded} naming your brand` : null,
    skipped.invalid ? `${skipped.invalid} invalid` : null,
  ].filter(Boolean);
  return parts.length ? ` · skipped ${parts.join(", ")}` : "";
}
