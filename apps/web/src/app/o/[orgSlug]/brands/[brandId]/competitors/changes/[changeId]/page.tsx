import { getCompetitorChange, WATCHED_PAGE_KIND_LABELS } from "@acknowleg/domain/competitors";
import { ArrowLeftIcon } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand, orNotFound } from "@/modules/brands/load-brand";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Competitor change" };

function LineList({
  label,
  lines,
  total,
  tone,
}: {
  label: string;
  lines: string[];
  total: number;
  tone: "added" | "removed";
}) {
  const style = tone === "added" ? "border-l-emerald-500 bg-emerald-500/10" : "border-l-red-500 bg-red-500/10";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {label} ({total})
        </CardTitle>
        {total > lines.length ? <CardDescription>Showing the first {lines.length}.</CardDescription> : null}
      </CardHeader>
      <CardContent>
        {lines.length === 0 ? (
          <p className="text-sm text-muted-foreground">None.</p>
        ) : (
          <ul className="space-y-1" aria-label={label}>
            {lines.map((line, index) => (
              <li key={`${index}:${line}`} className={`border-l-2 px-3 py-1 text-sm ${style}`}>
                <span className="sr-only">{tone === "added" ? "Added: " : "Removed: "}</span>
                {line}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default async function CompetitorChangePage({
  params,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/competitors/changes/[changeId]">) {
  const { orgSlug, brandId, changeId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const change = await orNotFound(() => getCompetitorChange(ctx, brand.id, changeId));

  return (
    <div className="space-y-6">
      <Link
        href={`/o/${orgSlug}/brands/${brand.id}/competitors` as Route}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden /> Back to competitors
      </Link>
      <Card>
        <CardHeader>
          <CardDescription>
            {change.page.competitor.name} · {WATCHED_PAGE_KIND_LABELS[change.page.kind]}
          </CardDescription>
          <CardTitle className="text-lg break-all">{change.page.url}</CardTitle>
          <div className="flex flex-wrap gap-2 pt-2 text-xs">
            <Badge variant="outline">Before: {formatDateTime(change.before.fetchedAt)}</Badge>
            <Badge variant="outline">After: {formatDateTime(change.after.fetchedAt)}</Badge>
            {change.after.title ? <Badge variant="outline">Title: {change.after.title}</Badge> : null}
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Lines of readable text that appear in one version and not the other. Reordered content is not counted as a
            change. Both snapshots are stored as evidence.
          </p>
        </CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <LineList label="Removed" lines={change.removedLines} total={change.removedCount} tone="removed" />
        <LineList label="Added" lines={change.addedLines} total={change.addedCount} tone="added" />
      </div>
    </div>
  );
}
