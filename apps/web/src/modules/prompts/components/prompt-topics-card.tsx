import type { PromptTopics } from "@acknowleg/domain/prompts";
import { groupPromptsAction, mergeTopicAction, renameTopicAction } from "@/modules/prompts/topic-actions";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { InlineTextForm } from "@/shared/components/inline-text-form";
import { SelectForm } from "@/shared/components/select-form";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

interface PromptTopicsCardProps {
  orgSlug: string;
  brandId: string;
  data: PromptTopics;
  promptCount: number;
  canWrite: boolean;
}

/** Topics found by grouping similar prompts; people can rename and merge them. */
export function PromptTopicsCard({ orgSlug, brandId, data, promptCount, canWrite }: PromptTopicsCardProps) {
  const running = data.latest?.status === "queued" || data.latest?.status === "running";
  const output = data.latest?.output;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Topics</CardTitle>
        <CardDescription>
          Similar prompts grouped by meaning (text embeddings), named after the words they share. Renamed topics and
          prompts you move by hand stay as you set them when you regroup.
        </CardDescription>
        {canWrite && data.available && promptCount >= 2 ? (
          <CardAction>
            <ActionButton
              action={groupPromptsAction.bind(null, orgSlug, brandId)}
              variant="outline"
              size="sm"
              disabled={running}
            >
              {data.topics.length ? "Regroup prompts" : "Group prompts into topics"}
            </ActionButton>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {running ? <AutoRefresh /> : null}
        {running ? (
          <p className="text-sm text-muted-foreground" role="status">
            Grouping prompts…
          </p>
        ) : null}
        {data.latest?.status === "failed" ? (
          <Alert variant="destructive">
            <AlertDescription>The last grouping failed. Try again later.</AlertDescription>
          </Alert>
        ) : null}
        {!data.available && data.topics.length === 0 ? (
          <p className="text-sm text-muted-foreground">No embedding model is configured to group prompts.</p>
        ) : null}
        {data.available && data.topics.length === 0 && !running ? (
          <p className="text-sm text-muted-foreground">
            {promptCount >= 2 ? "Prompts are not grouped yet." : "Add at least two prompts to group them into topics."}
          </p>
        ) : null}
        {data.topics.length > 0 ? (
          <ul className="divide-y rounded-lg border" aria-label="Topics">
            {data.topics.map((topic) => (
              <li key={topic.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{topic.name}</span>
                  <Badge variant="outline">{topic.nameSource === "user" ? "Renamed" : "Auto-named"}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {topic.promptIds.length} prompt{topic.promptIds.length === 1 ? "" : "s"}
                  </span>
                </div>
                {canWrite ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <InlineTextForm
                      action={renameTopicAction.bind(null, orgSlug, brandId, topic.id)}
                      name="name"
                      label={`Rename ${topic.name}`}
                      defaultValue={topic.name}
                      maxLength={80}
                      submitLabel="Rename"
                    />
                    {data.topics.length > 1 ? (
                      <SelectForm
                        action={mergeTopicAction.bind(null, orgSlug, brandId, topic.id)}
                        name="targetId"
                        label={`Merge ${topic.name} into`}
                        hideLabel
                        options={data.topics
                          .filter((t) => t.id !== topic.id)
                          .map((t) => ({ value: t.id, label: t.name }))}
                        defaultValue={data.topics.find((t) => t.id !== topic.id)!.id}
                        submitLabel="Merge into"
                      />
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {output && data.latest ? (
          <p className="text-xs text-muted-foreground">
            Last grouped {formatDateTime(data.latest.createdAt)}: {output.prompts} prompts, {output.topics} topics,{" "}
            {output.ungrouped} not similar to any other · {output.engine} · {output.model} · similarity ≥{" "}
            {output.threshold}
            {output.skipped ? ` · ${output.skipped} prompts over the limit were not grouped` : ""}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
