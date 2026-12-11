import type { Prompt } from "@statwide/db";
import { languageLabel } from "@statwide/domain/languages";
import type { TopicSummary } from "@statwide/domain/prompts";
import { deletePromptAction, setPromptActiveAction } from "@/modules/prompts/actions";
import { movePromptAction } from "@/modules/prompts/topic-actions";
import { ActionButton } from "@/shared/components/action-button";
import { ConfirmActionButton } from "@/shared/components/confirm-action-button";
import { SelectForm } from "@/shared/components/select-form";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

interface PromptListTableProps {
  orgSlug: string;
  brandId: string;
  prompts: Prompt[];
  topics: TopicSummary[];
  canWrite: boolean;
}

/** Tracked prompts with their topic; writers can move a prompt, pause it or delete it. */
export function PromptListTable({ orgSlug, brandId, prompts, topics, canWrite }: PromptListTableProps) {
  const topicName = new Map(topics.map((t) => [t.id, t.name]));
  const destinations = [
    { value: "auto", label: "Automatic" },
    ...topics.map((t) => ({ value: t.id, label: t.name })),
    { value: "new", label: "New topic" },
    { value: "none", label: "No topic" },
  ];

  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Prompt</TableHead>
            <TableHead>Topic</TableHead>
            <TableHead>Market</TableHead>
            <TableHead>Status</TableHead>
            {canWrite ? <TableHead className="text-right">Actions</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {prompts.map((prompt) => (
            <TableRow key={prompt.id}>
              <TableCell className="max-w-xl whitespace-normal">{prompt.text}</TableCell>
              <TableCell>
                {canWrite && topics.length > 0 ? (
                  <SelectForm
                    action={movePromptAction.bind(null, orgSlug, brandId, prompt.id)}
                    name="destination"
                    label={`Topic for "${prompt.text}"`}
                    hideLabel
                    options={destinations}
                    defaultValue={prompt.topicPinned ? (prompt.topicId ?? "none") : "auto"}
                    submitLabel="Move"
                  />
                ) : (
                  <span className="text-sm text-muted-foreground">
                    {prompt.topicId ? topicName.get(prompt.topicId) : "—"}
                  </span>
                )}
                {canWrite && !prompt.topicPinned && prompt.topicId ? (
                  <p className="pt-1 text-xs text-muted-foreground">Now: {topicName.get(prompt.topicId)}</p>
                ) : null}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {prompt.country} · {languageLabel(prompt.language)}
              </TableCell>
              <TableCell>
                <Badge variant={prompt.isActive ? "secondary" : "outline"}>
                  {prompt.isActive ? "Active" : "Paused"}
                </Badge>
              </TableCell>
              {canWrite ? (
                <TableCell>
                  <div className="flex justify-end gap-2">
                    <ActionButton
                      size="sm"
                      variant="outline"
                      action={setPromptActiveAction.bind(null, orgSlug, brandId, prompt.id, !prompt.isActive)}
                    >
                      {prompt.isActive ? "Pause" : "Resume"}
                    </ActionButton>
                    <ConfirmActionButton
                      size="sm"
                      label="Delete"
                      confirmLabel="Delete"
                      question="Delete this prompt?"
                      action={deletePromptAction.bind(null, orgSlug, brandId, prompt.id)}
                    />
                  </div>
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
