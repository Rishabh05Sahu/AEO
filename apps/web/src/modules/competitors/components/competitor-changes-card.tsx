import { WATCHED_PAGE_KIND_LABELS, type listCompetitorChanges } from "@acknowleg/domain/competitors";
import type { Route } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

interface CompetitorChangesCardProps {
  basePath: string;
  changes: Awaited<ReturnType<typeof listCompetitorChanges>>;
}

/** Newest changes detected on watched competitor pages; each opens its before/after evidence. */
export function CompetitorChangesCard({ basePath, changes }: CompetitorChangesCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Competitor changes</CardTitle>
        <CardDescription>Text added or removed on watched pages since the previous snapshot.</CardDescription>
      </CardHeader>
      <CardContent>
        {changes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No changes detected yet.</p>
        ) : (
          <ul className="divide-y rounded-lg border" aria-label="Competitor changes">
            {changes.map((change) => (
              <li key={change.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <Link
                  href={`${basePath}/competitors/changes/${change.id}` as Route}
                  className="text-sm font-medium underline"
                >
                  {change.page.competitor.name} changed its {WATCHED_PAGE_KIND_LABELS[change.page.kind].toLowerCase()}{" "}
                  page
                </Link>
                <span className="text-xs text-muted-foreground">
                  +{change.addedCount} / −{change.removedCount} lines · {formatDateTime(change.detectedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
