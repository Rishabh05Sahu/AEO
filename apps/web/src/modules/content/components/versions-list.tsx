import type { getContentDocument } from "@acknowleg/domain/content";
import { restoreVersionAction } from "@/modules/content/actions";
import { ActionButton } from "@/shared/components/action-button";
import { formatDateTime } from "@/shared/utilities/format";

type Data = Awaited<ReturnType<typeof getContentDocument>>;

const ORIGIN: Record<string, string> = { generated: "AI draft", edited: "Edited", restored: "Restored" };

interface VersionsListProps {
  orgSlug: string;
  brandId: string;
  documentId: string;
  versions: Data["versions"];
  approvedVersionId: string | null;
  canWrite: boolean;
}

/** CNT-36: every saved version; restoring copies it into a new version. */
export function VersionsList({
  orgSlug,
  brandId,
  documentId,
  versions,
  approvedVersionId,
  canWrite,
}: VersionsListProps) {
  return (
    <ul className="divide-y rounded-lg border text-sm" aria-label="Versions">
      {versions.map((v, index) => (
        <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 p-2">
          <span>
            <span className="font-medium">v{v.number}</span> · {ORIGIN[v.origin]}
            {v.model ? ` (${v.engine} · ${v.model})` : ""} · {v.author ?? "system"} · {formatDateTime(v.createdAt)} ·
            score {v.score.score}
            {v.flags.length ? ` · ${v.flags.length} numbers to check` : ""}
            {v.id === approvedVersionId ? " · approved" : ""}
          </span>
          {canWrite && index > 0 ? (
            <ActionButton
              size="sm"
              variant="outline"
              action={restoreVersionAction.bind(null, orgSlug, brandId, documentId, v.id)}
            >
              Restore
            </ActionButton>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
