import type { listRecentChanges } from "@acknowleg/domain/visibility";
import { ArrowDownRightIcon, ArrowUpRightIcon, ShuffleIcon, type LucideIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { cn } from "@/shared/utilities/cn";
import { formatDateTime } from "@/shared/utilities/format";
import { describeChange, type ChangeTone } from "@acknowleg/domain/visibility";

type Change = Awaited<ReturnType<typeof listRecentChanges>>[number];

const TONE: Record<ChangeTone, { icon: LucideIcon; label: string; className: string }> = {
  negative: { icon: ArrowDownRightIcon, label: "Decline", className: "text-destructive" },
  positive: { icon: ArrowUpRightIcon, label: "Improvement", className: "text-success" },
  neutral: { icon: ShuffleIcon, label: "Change", className: "text-muted-foreground" },
};

/** Recent structured answer changes, each linking to the current and previous evidence. */
export function ChangeFeed({
  changes,
  brandName,
  basePath,
}: {
  changes: Change[];
  brandName: string;
  basePath: string;
}) {
  if (changes.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No changes yet. Changes appear once a prompt has been answered at least twice by the same engine.
      </p>
    );
  }
  return (
    <ul className="grid gap-3">
      {changes.map((change) => {
        const description = describeChange(change, brandName);
        const tone = TONE[description.tone];
        return (
          <li key={change.id} className="flex gap-3 border-b pb-3 last:border-0 last:pb-0">
            <tone.icon className={cn("mt-0.5 size-4 shrink-0", tone.className)} aria-label={tone.label} />
            <div className="grid gap-1 text-sm">
              <p className="font-medium">{description.headline}</p>
              <p className="text-muted-foreground">
                {change.engine} · “{change.promptText}” · {formatDateTime(change.createdAt)}
              </p>
              {description.details.map((detail) => (
                <p key={detail} className="text-muted-foreground">
                  {detail}
                </p>
              ))}
              <p className="flex gap-3">
                <Link
                  href={`${basePath}/answers/${change.snapshotId}` as Route}
                  className="text-primary hover:underline"
                >
                  New answer
                </Link>
                <Link
                  href={`${basePath}/answers/${change.previousSnapshotId}` as Route}
                  className="text-primary hover:underline"
                >
                  Previous answer
                </Link>
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
