import type { getContentDocument } from "@acknowleg/domain/content";
import { publishAction } from "@/modules/content/actions";
import { ActionForm } from "@/shared/components/action-form";
import { Badge } from "@/shared/components/ui/badge";
import { formatDateTime } from "@/shared/utilities/format";
import { ScheduleInput } from "./schedule-input";

type Data = Awaited<ReturnType<typeof getContentDocument>>;

const boxClass = "h-9 rounded-md border border-input bg-transparent px-2 text-sm font-normal";
const MODE: Record<string, string> = { draft: "Hidden draft", publish: "Published", schedule: "Scheduled" };

interface PublishPanelProps {
  orgSlug: string;
  brandId: string;
  data: Data;
  canPublish: boolean;
}

/**
 * Publishes the approved version to a verified WordPress site (one post per document and site;
 * later publications update it), and republishes earlier published versions (rollback).
 */
export function PublishPanel({ orgSlug, brandId, data, canPublish }: PublishPanelProps) {
  const { document, connections, publications, versions } = data;
  const approved = versions.find((v) => v.id === document.approvedVersionId);
  const published = [
    ...new Map(publications.filter((p) => p.status === "succeeded").map((p) => [p.versionId, p])).values(),
  ];
  const action = publishAction.bind(null, orgSlug, brandId, document.id);
  const target = (
    <div className="grid gap-3 md:grid-cols-2">
      <label className="grid gap-1.5 text-sm font-medium">
        Site
        <select name="connectionId" className={boxClass}>
          {connections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.siteUrl}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        As
        <select name="mode" defaultValue="draft" className={boxClass}>
          <option value="draft">Hidden draft (not visible on the site)</option>
          <option value="publish">Published now</option>
          <option value="schedule">Scheduled</option>
        </select>
      </label>
    </div>
  );

  return (
    <div className="space-y-4 text-sm">
      {!canPublish ? <p className="text-muted-foreground">Admins and owners publish content.</p> : null}
      {canPublish && connections.length === 0 ? (
        <p className="text-muted-foreground">Connect a WordPress site on the Content page first.</p>
      ) : null}
      {canPublish && connections.length && document.status === "approved" && approved ? (
        <ActionForm action={action} submitLabel={`Publish v${approved.number}`} className="rounded-lg border p-3">
          {target}
          <ScheduleInput name="scheduledFor" />
        </ActionForm>
      ) : null}
      {canPublish && connections.length && document.status !== "approved" ? (
        <p className="text-muted-foreground">Only an approved version can be published.</p>
      ) : null}
      {publications.length ? (
        <ul className="divide-y rounded-lg border" aria-label="Publications">
          {publications.map((p) => (
            <li key={p.id} className="space-y-1 p-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={p.status === "failed" ? "destructive" : p.status === "succeeded" ? "default" : "secondary"}
                >
                  {p.status}
                </Badge>
                <span>
                  v{p.version.number} · {MODE[p.mode]}
                  {p.scheduledFor ? ` for ${formatDateTime(p.scheduledFor)}` : ""} · {p.connection.siteUrl}
                  {p.action ? ` · post ${p.action}` : ""} · {formatDateTime(p.completedAt ?? p.createdAt)}
                </span>
                {p.remoteUrl ? (
                  <a href={p.remoteUrl} target="_blank" rel="noreferrer noopener" className="underline">
                    View on site ({p.remoteStatus})
                  </a>
                ) : null}
              </div>
              {p.errorMessage ? <p className="text-red-600">{p.errorMessage}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canPublish && connections.length && published.length > 1 ? (
        <ActionForm action={action} submitLabel="Republish (roll back)" className="rounded-lg border p-3">
          <label className="grid gap-1.5 text-sm font-medium">
            Version
            <select name="versionId" className={boxClass}>
              {published.map((p) => (
                <option key={p.versionId} value={p.versionId}>
                  v{p.version.number}
                </option>
              ))}
            </select>
          </label>
          {target}
        </ActionForm>
      ) : null}
    </div>
  );
}
