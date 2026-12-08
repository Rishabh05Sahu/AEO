import type { getFactCheck } from "@acknowleg/domain/factcheck";
import type { Route } from "next";
import Link from "next/link";
import { setIssueStatusAction } from "@/modules/factcheck/actions";
import { ActionButton } from "@/shared/components/action-button";
import { Badge } from "@/shared/components/ui/badge";
import { formatDateTime } from "@/shared/utilities/format";

type Issue = Awaited<ReturnType<typeof getFactCheck>>["issues"][number];

const SEVERITY: Record<string, "destructive" | "default" | "secondary"> = {
  high: "destructive",
  medium: "default",
  low: "secondary",
};

interface IssueListProps {
  orgSlug: string;
  brandId: string;
  issues: Issue[];
  canWrite: boolean;
}

/** Statements in AI answers that contradict the brand's claims: the answer's own words next to the claim. */
export function IssueList({ orgSlug, brandId, issues, canWrite }: IssueListProps) {
  if (issues.length === 0) return <p className="text-sm text-muted-foreground">No contradictions found.</p>;
  return (
    <ul className="divide-y rounded-lg border" aria-label="FactCheck issues">
      {issues.map((issue) => {
        const act = (status: "open" | "resolved" | "dismissed") =>
          setIssueStatusAction.bind(null, orgSlug, brandId, issue.id, status);
        return (
          <li key={issue.id} className="space-y-2 p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant={SEVERITY[issue.severity] ?? "secondary"}>{issue.severity} priority</Badge>
              <Badge variant="outline">{issue.claim.type}</Badge>
              <Badge variant="outline">{issue.status}</Badge>
              <span className="text-muted-foreground">
                in {issue.occurrences} answer{issue.occurrences === 1 ? "" : "s"} · last{" "}
                {formatDateTime(issue.lastSeenAt)}
              </span>
            </div>
            <div className="grid gap-2 text-sm md:grid-cols-2">
              <blockquote className="border-l-2 border-l-red-500 pl-3">
                <span className="block text-xs text-muted-foreground">AI answer said</span>“{issue.excerpt}”
              </blockquote>
              <blockquote className="border-l-2 border-l-emerald-500 pl-3">
                <span className="block text-xs text-muted-foreground">Your claim</span>
                {issue.claim.text}
                {issue.claim.sourceUrl ? (
                  <a
                    href={issue.claim.sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="ml-1 text-xs underline"
                  >
                    source
                  </a>
                ) : null}
              </blockquote>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/o/${orgSlug}/brands/${brandId}/answers/${issue.lastSnapshotId}` as Route}
                className="text-xs underline"
              >
                Open latest answer
              </Link>
              {canWrite && issue.status === "open" ? (
                <>
                  <ActionButton size="sm" variant="outline" action={act("resolved")}>
                    Mark resolved
                  </ActionButton>
                  <ActionButton size="sm" variant="outline" action={act("dismissed")}>
                    Dismiss
                  </ActionButton>
                </>
              ) : null}
              {canWrite && issue.status !== "open" ? (
                <ActionButton size="sm" variant="outline" action={act("open")}>
                  Reopen
                </ActionButton>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
