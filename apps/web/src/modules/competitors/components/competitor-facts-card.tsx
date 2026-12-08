import type { getCompetitorFacts } from "@acknowleg/domain/competitors";
import { requestFactsAction } from "@/modules/competitors/watch-actions";
import { ActionButton } from "@/shared/components/action-button";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";

type Data = Awaited<ReturnType<typeof getCompetitorFacts>>;
const MATRIX_ROWS = 40;
const SHOWN_FEATURES = 30;

interface CompetitorFactsCardProps {
  orgSlug: string;
  brandId: string;
  data: Data;
  canWrite: boolean;
}

function IntegrationMatrixTable({ matrix }: { matrix: Data["integrationMatrix"] }) {
  if (matrix.rows.length === 0 || matrix.competitors.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Integrations by competitor</p>
      <Table aria-label="Integrations by competitor">
        <TableHeader>
          <TableRow>
            <TableHead>Integration</TableHead>
            {matrix.competitors.map((c) => (
              <TableHead key={c.id} className="text-center">
                {c.name}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {matrix.rows.slice(0, MATRIX_ROWS).map((row) => (
            <TableRow key={row.key}>
              <TableCell>{row.name}</TableCell>
              {matrix.competitors.map((c) => (
                <TableCell key={c.id} className="text-center">
                  {row.present[c.id] ? "✓" : <span className="text-muted-foreground">—</span>}
                  <span className="sr-only">{row.present[c.id] ? "listed" : "not listed"}</span>
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {matrix.rows.length > MATRIX_ROWS ? (
        <p className="text-xs text-muted-foreground">
          Showing {MATRIX_ROWS} of {matrix.rows.length} integrations, most widely listed first.
        </p>
      ) : null}
    </div>
  );
}

/** Features and integrations quoted from watched pages; matrix columns are only competitors whose page was read. */
export function CompetitorFactsCard({ orgSlug, brandId, data, canWrite }: CompetitorFactsCardProps) {
  if (data.pages.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Competitor features and integrations</CardTitle>
        <CardDescription>
          Read from watched features and integrations pages: an AI model may only point at lines, and each item is kept
          only if its name is on that line. &quot;—&quot; means not listed on the watched page, not that it is missing
          from the product.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {data.changes.length > 0 ? (
          <ul className="divide-y rounded-lg border" aria-label="Feature and integration changes">
            {data.changes.map((change) => (
              <li key={change.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span>
                  <span className="font-medium">{change.page.competitor.name}:</span>{" "}
                  {change.change === "added" ? "added" : "removed"} {change.kind} &quot;{change.name}&quot;
                </span>
                <span className="text-xs text-muted-foreground">{formatDateTime(change.detectedAt)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <IntegrationMatrixTable matrix={data.integrationMatrix} />
        {data.pages.map((page) => {
          const extraction = page.extraction;
          const features = extraction?.facts.filter((f) => f.kind === "feature") ?? [];
          const integrations = extraction?.facts.filter((f) => f.kind === "integration") ?? [];
          const retry =
            canWrite && data.available && page.snapshotAt && (!extraction || extraction.status === "failed");
          return (
            <section key={page.id} className="space-y-2" aria-label={`${page.competitorName} ${page.kind}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  {page.competitorName} · {page.kind}{" "}
                  <span className="font-normal text-muted-foreground">
                    · {page.snapshotAt ? `as of ${formatDateTime(page.snapshotAt)}` : "not read yet"}
                    {extraction?.status === "extracted"
                      ? ` · ${features.length} features, ${integrations.length} integrations · ${extraction.model}`
                      : ""}
                  </span>
                </p>
                {retry ? (
                  <ActionButton
                    size="sm"
                    variant="outline"
                    action={requestFactsAction.bind(null, orgSlug, brandId, page.id)}
                  >
                    Read features
                  </ActionButton>
                ) : null}
              </div>
              {extraction?.status === "failed" ? (
                <p className="text-sm text-destructive">Reading failed: {extraction.errorMessage}</p>
              ) : null}
              {extraction?.status === "no_facts" ? (
                <p className="text-sm text-muted-foreground">No features or integrations found in the page text.</p>
              ) : null}
              {features.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5" aria-label={`${page.competitorName} features`}>
                  {features.slice(0, SHOWN_FEATURES).map((f) => (
                    <li key={f.id}>
                      <Badge variant="outline" title={`Page line ${f.line}`}>
                        {f.name}
                      </Badge>
                    </li>
                  ))}
                  {features.length > SHOWN_FEATURES ? (
                    <li className="text-xs text-muted-foreground">and {features.length - SHOWN_FEATURES} more</li>
                  ) : null}
                </ul>
              ) : null}
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
