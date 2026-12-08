import { WATCHED_PAGE_KIND_LABELS, WATCHED_PAGE_KINDS, type listWatchedPages } from "@acknowleg/domain/competitors";
import {
  checkPageAction,
  removePageAction,
  setPageActiveAction,
  watchPageAction,
} from "@/modules/competitors/watch-actions";
import { ActionButton } from "@/shared/components/action-button";
import { ConfirmActionButton } from "@/shared/components/confirm-action-button";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";
import { WatchPageForm } from "./watch-page-form";

interface WatchedPagesCardProps {
  orgSlug: string;
  brandId: string;
  pages: Awaited<ReturnType<typeof listWatchedPages>>;
  competitors: { id: string; name: string; domain: string | null }[];
  canWrite: boolean;
}

/** Competitor pages re-read daily; a change in their text is recorded with before/after evidence. */
export function WatchedPagesCard({ orgSlug, brandId, pages, competitors, canWrite }: WatchedPagesCardProps) {
  const withDomain = competitors.flatMap((c) => (c.domain ? [{ id: c.id, name: c.name, domain: c.domain }] : []));
  const kinds = WATCHED_PAGE_KINDS.map((k) => ({ value: k, label: WATCHED_PAGE_KIND_LABELS[k] }));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Watched pages</CardTitle>
        <CardDescription>
          Public competitor pages read once a day, only where their robots.txt allows it. We compare the readable text
          in the HTML, so content loaded by JavaScript is not seen.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {canWrite && withDomain.length > 0 ? (
          <WatchPageForm action={watchPageAction.bind(null, orgSlug, brandId)} competitors={withDomain} kinds={kinds} />
        ) : null}
        {canWrite && withDomain.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add a competitor with a domain to watch its pages.</p>
        ) : null}
        {pages.length === 0 ? (
          <p className="text-sm text-muted-foreground">No pages watched yet.</p>
        ) : (
          <div className="rounded-lg border">
            <Table aria-label="Watched pages">
              <TableHeader>
                <TableRow>
                  <TableHead>Page</TableHead>
                  <TableHead>Last check</TableHead>
                  <TableHead className="text-right">Changes</TableHead>
                  {canWrite ? <TableHead className="text-right">Actions</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {pages.map((page) => (
                  <TableRow key={page.id}>
                    <TableCell className="max-w-md whitespace-normal">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{page.competitor.name}</span>
                        <Badge variant="outline">{WATCHED_PAGE_KIND_LABELS[page.kind]}</Badge>
                        {page.isActive ? null : <Badge variant="secondary">Paused</Badge>}
                      </div>
                      <a
                        href={page.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-xs break-all text-muted-foreground underline"
                      >
                        {page.url}
                      </a>
                    </TableCell>
                    <TableCell className="text-sm whitespace-normal">
                      {page.lastCheckedAt ? (
                        <>
                          <span>{page.lastStatus}</span>
                          <span className="block text-xs text-muted-foreground">
                            {formatDateTime(page.lastCheckedAt)}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Not checked yet</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{page._count.changes}</TableCell>
                    {canWrite ? (
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          {page.isActive ? (
                            <ActionButton
                              size="sm"
                              variant="outline"
                              action={checkPageAction.bind(null, orgSlug, brandId, page.id)}
                            >
                              Check now
                            </ActionButton>
                          ) : null}
                          <ActionButton
                            size="sm"
                            variant="outline"
                            action={setPageActiveAction.bind(null, orgSlug, brandId, page.id, !page.isActive)}
                          >
                            {page.isActive ? "Pause" : "Resume"}
                          </ActionButton>
                          {page._count.changes === 0 ? (
                            <ConfirmActionButton
                              size="sm"
                              label="Remove"
                              confirmLabel="Remove"
                              question="Stop watching this page?"
                              action={removePageAction.bind(null, orgSlug, brandId, page.id)}
                            />
                          ) : null}
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
