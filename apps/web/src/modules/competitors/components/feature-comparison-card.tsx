import type { getFeatureMatrix } from "@acknowleg/domain/competitors";
import { compareFeaturesAction } from "@/modules/competitors/watch-actions";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";

type Matrix = Awaited<ReturnType<typeof getFeatureMatrix>>;
const MAX_ROWS = 50;

interface FeatureComparisonCardProps {
  orgSlug: string;
  brandId: string;
  matrix: Matrix;
  /** Whether any competitor features have been read, so a comparison can run. */
  hasFeatures: boolean;
  canWrite: boolean;
}

/** Capabilities listed by two or more competitors, each cell in that competitor's own words. */
export function FeatureComparisonCard({ orgSlug, brandId, matrix, hasFeatures, canWrite }: FeatureComparisonCardProps) {
  if (!hasFeatures) return null;
  const running = matrix.latest?.status === "queued" || matrix.latest?.status === "running";
  const output = matrix.latest?.output;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Feature comparison</CardTitle>
        <CardDescription>
          Competitor features grouped by meaning (text embeddings, no AI-written text): each cell shows that
          competitor&apos;s own wording. &quot;—&quot; means not listed on its watched pages.
        </CardDescription>
        {canWrite && matrix.available ? (
          <CardAction>
            <ActionButton
              action={compareFeaturesAction.bind(null, orgSlug, brandId)}
              variant="outline"
              size="sm"
              disabled={running}
            >
              {matrix.latest ? "Refresh comparison" : "Compare features"}
            </ActionButton>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {running ? <AutoRefresh /> : null}
        {running ? (
          <p className="text-sm text-muted-foreground" role="status">
            Comparing features…
          </p>
        ) : null}
        {!matrix.latest && !running ? <p className="text-sm text-muted-foreground">Not compared yet.</p> : null}
        {matrix.latest && matrix.shared.length === 0 && !running ? (
          <p className="text-sm text-muted-foreground">No capability is listed by two or more competitors yet.</p>
        ) : null}
        {matrix.shared.length > 0 ? (
          <Table aria-label="Feature comparison">
            <TableHeader>
              <TableRow>
                <TableHead>Capability</TableHead>
                {matrix.competitors.map((c) => (
                  <TableHead key={c.id}>{c.name}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {matrix.shared.slice(0, MAX_ROWS).map((group) => (
                <TableRow key={group.id}>
                  <TableCell className="font-medium">{group.name}</TableCell>
                  {matrix.competitors.map((c) => {
                    const own = group.members.filter((m) => m.competitorId === c.id);
                    return (
                      <TableCell key={c.id} className="max-w-xs text-sm whitespace-normal">
                        {own.length ? (
                          own.map((m) => (
                            <span key={m.id} className="block" title={`Page line ${m.line}`}>
                              {m.name}
                            </span>
                          ))
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
        {matrix.unique.length > 0 ? (
          <details className="rounded-lg border">
            <summary className="cursor-pointer p-3 text-sm">
              {matrix.unique.length} features listed by only one competitor
            </summary>
            <div className="space-y-3 border-t p-3">
              {matrix.competitors.map((c) => {
                const names = matrix.unique.filter((g) => g.members[0]?.competitorId === c.id).map((g) => g.name);
                return names.length ? (
                  <p key={c.id} className="text-sm">
                    <span className="font-medium">{c.name}:</span> {names.join(" · ")}
                  </p>
                ) : null;
              })}
            </div>
          </details>
        ) : null}
        {output && matrix.latest ? (
          <p className="text-xs text-muted-foreground">
            Compared {formatDateTime(matrix.latest.createdAt)}: {output.features} features, {output.shared} shared
            capabilities · {output.model} · similarity ≥ {output.threshold}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
