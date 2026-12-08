import type { getCrawlerAnalytics } from "@acknowleg/domain/crawler-analytics";
import { deleteLogAction, uploadLogAction } from "@/modules/website/log-actions";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { ConfirmActionButton } from "@/shared/components/confirm-action-button";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";
import { CrawlerTable } from "./crawler-table";
import { LogUploadForm } from "./log-upload-form";

type Analytics = Awaited<ReturnType<typeof getCrawlerAnalytics>>;

interface CrawlerActivityCardProps {
  orgSlug: string;
  brandId: string;
  analytics: Analytics;
  canWrite: boolean;
}

/** AI crawler visits and AI-referred human visits, measured from uploaded access logs. */
export function CrawlerActivityCard({ orgSlug, brandId, analytics, canWrite }: CrawlerActivityCardProps) {
  const pending = analytics.imports.some((i) => i.status === "queued");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">AI crawler activity and AI referrals</CardTitle>
        <CardDescription>
          Measured from your server&apos;s access logs. Crawlers are identified by user agent and, where the operator
          publishes its IP ranges, verified against them.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {pending ? <AutoRefresh /> : null}
        {canWrite ? <LogUploadForm action={uploadLogAction.bind(null, orgSlug, brandId)} /> : null}
        {analytics.overlapping ? (
          <Alert>
            <AlertDescription>
              Some uploads cover overlapping time periods, so their requests are counted twice. Delete duplicates.
            </AlertDescription>
          </Alert>
        ) : null}
        {analytics.imports.length > 0 ? (
          <Table aria-label="Log uploads">
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead>Period</TableHead>
                <TableHead>Result</TableHead>
                {canWrite ? <TableHead className="text-right">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {analytics.imports.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="text-sm">{i.fileName}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {i.firstSeen && i.lastSeen ? `${formatDateTime(i.firstSeen)} – ${formatDateTime(i.lastSeen)}` : "—"}
                  </TableCell>
                  <TableCell className="text-sm whitespace-normal">
                    {i.status === "queued" ? "Processing…" : null}
                    {i.status === "failed" ? <span className="text-destructive">{i.errorMessage}</span> : null}
                    {i.status === "processed"
                      ? `${i.parsed} of ${i.lines} lines read · ${i.crawlerHits} AI crawler requests · ${i.referralVisits} AI-referred visits`
                      : null}
                  </TableCell>
                  {canWrite ? (
                    <TableCell className="text-right">
                      <ConfirmActionButton
                        size="sm"
                        label="Delete"
                        confirmLabel="Delete"
                        question="Delete this upload and its counts?"
                        action={deleteLogAction.bind(null, orgSlug, brandId, i.id)}
                      />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">No access logs uploaded yet.</p>
        )}
        <CrawlerTable crawlers={analytics.crawlers} />
        {analytics.referralSources.length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">
              AI-referred visits:{" "}
              <span className="font-normal">
                {analytics.referralSources.map((s) => `${s.source} ${s.visits}`).join(" · ")}
              </span>
            </p>
            <ul className="text-sm text-muted-foreground" aria-label="Top AI-referred landing pages">
              {analytics.landingPages.map((p) => (
                <li key={`${p.source}${p.path}`}>
                  {p.path} — {p.visits} from {p.source}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
