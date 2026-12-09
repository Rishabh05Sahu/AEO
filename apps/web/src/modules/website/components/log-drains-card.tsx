import { listLogDrains } from "@statwide/domain/crawler-analytics";
import { can, type TenantContext } from "@statwide/tenancy";
import { ActionButton } from "@/shared/components/action-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";
import { createLogDrainAction, deleteLogDrainAction } from "../drain-actions";
import { CreateDrainForm } from "./create-drain-form";

const n = (v: number) => v.toLocaleString("en-US");

/** A8: live AI crawler data pushed by the site's host instead of uploaded log files. */
export async function LogDrainsCard({
  ctx,
  orgSlug,
  brandId,
}: {
  ctx: TenantContext;
  orgSlug: string;
  brandId: string;
}) {
  const drains = await listLogDrains(ctx, brandId);
  const admin = can(ctx, "integration:manage");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Live crawler data (log drain)</CardTitle>
        <CardDescription>
          Let your host send request logs here continuously instead of uploading files. Only requests from AI crawlers
          and visits referred by AI assistants are kept; everything else is discarded on arrival. Kept requests are
          added to the crawler activity above every hour, then deleted (aggregates are kept for 90 days).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {drains.length ? (
          <Table aria-label="Log drains">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>URL</TableHead>
                <TableHead>Last push</TableHead>
                <TableHead className="text-right">Requests received</TableHead>
                <TableHead className="text-right">AI requests kept</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {drains.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>{d.name}</TableCell>
                  <TableCell>
                    <code>…/drain/{d.prefix}…</code>
                  </TableCell>
                  <TableCell className="text-xs">
                    {d.lastReceivedAt ? formatDateTime(d.lastReceivedAt) : "nothing yet"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{n(d.receivedTotal)}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(d.keptTotal)}</TableCell>
                  <TableCell>
                    {admin ? (
                      <ActionButton action={deleteLogDrainAction.bind(null, orgSlug, brandId, d.id)} variant="outline">
                        Delete
                      </ActionButton>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
        {admin ? (
          <>
            <CreateDrainForm action={createLogDrainAction.bind(null, orgSlug, brandId)} />
            <div className="space-y-1 text-muted-foreground">
              <p>
                <strong>Vercel:</strong> Team Settings › Log Drains › Add, choose the project, sources Edge (and
                Static), format JSON or NDJSON, and paste the URL. If Vercel shows a verification value, create the URL
                here with it first.
              </p>
              <p>
                <strong>Cloudflare:</strong> Logpush (Enterprise) › HTTP destination with the HTTP requests dataset,
                fields EdgeStartTimestamp, ClientIP, ClientRequestMethod, ClientRequestPath, EdgeResponseStatus,
                ClientRequestReferer and ClientRequestUserAgent. On other plans, a Worker can POST the same JSON fields.
              </p>
              <p>
                <strong>Anything else:</strong> POST JSON or NDJSON records with time, ip, method, path, status,
                referrer and userAgent. Gzip is accepted.
              </p>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
