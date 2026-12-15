import { listReportLinks } from "@statwide/domain/client-reports";
import { can, type TenantContext } from "@statwide/tenancy";
import { ActionButton } from "@/shared/components/action-button";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";
import { createReportLinkAction, revokeReportLinkAction } from "./actions";
import { CreateReportLinkForm } from "./create-link-form";
import { ReportScheduleForm } from "./schedule-form";

/** A17: read-only client report links for one brand, under the organization's report branding. */
export async function ReportLinksCard({
  ctx,
  orgSlug,
  brandId,
}: {
  ctx: TenantContext;
  orgSlug: string;
  brandId: string;
}) {
  const links = await listReportLinks(ctx, brandId);
  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle className="text-base">Client report links</CardTitle>
        <CardDescription>
          A read-only page with this brand&apos;s AI visibility for the last 30 days, under your report name, colour and
          logo (Settings › Organization). No login needed: anyone with the link can view it until it expires or you
          revoke it. It never shows AI answers, prompts, contacts or settings. Each link can also be emailed to your
          client weekly or monthly, and the page prints to PDF with your branding.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <CreateReportLinkForm
          action={createReportLinkAction.bind(null, orgSlug, brandId)}
          canShareRevenue={can(ctx, "revenue:read")}
        />
        {links.length ? (
          <Table aria-label="Client report links">
            <TableHeader>
              <TableRow>
                <TableHead>For</TableHead>
                <TableHead>Link</TableHead>
                <TableHead>Last viewed</TableHead>
                <TableHead>Status</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {links.map((l) => {
                const expired = l.expiresAt !== null && l.expiresAt <= new Date();
                const live = !l.revokedAt && !expired;
                return [
                  <TableRow key={l.id}>
                    <TableCell>
                      {l.name}
                      {l.includeRevenue ? <span className="text-xs text-muted-foreground"> · with revenue</span> : null}
                    </TableCell>
                    <TableCell>
                      <code>/r/{l.prefix}…</code>
                    </TableCell>
                    <TableCell className="text-xs">
                      {l.lastViewedAt ? formatDateTime(l.lastViewedAt) : "never"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={l.revokedAt || expired ? "destructive" : "outline"}>
                        {l.revokedAt ? "revoked" : expired ? "expired" : "active"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {l.revokedAt ? null : (
                        <ActionButton
                          action={revokeReportLinkAction.bind(null, orgSlug, brandId, l.id)}
                          variant="outline"
                        >
                          Revoke
                        </ActionButton>
                      )}
                    </TableCell>
                  </TableRow>,
                  live && l.schedulable ? (
                    <TableRow key={`${l.id}-emails`}>
                      <TableCell colSpan={5} className="bg-muted/30">
                        <ReportScheduleForm orgSlug={orgSlug} brandId={brandId} link={l} />
                      </TableCell>
                    </TableRow>
                  ) : null,
                ];
              })}
            </TableBody>
          </Table>
        ) : null}
      </CardContent>
    </Card>
  );
}
