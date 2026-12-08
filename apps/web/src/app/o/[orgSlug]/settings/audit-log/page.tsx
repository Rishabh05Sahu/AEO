import { listRecentAuditLogs } from "@acknowleg/domain/audit";
import { can } from "@acknowleg/tenancy";
import { ScrollTextIcon } from "lucide-react";
import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { requireTenant } from "@/server/tenant";
import { EmptyState } from "@/shared/components/empty-state";
import { PageHeader } from "@/shared/components/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditLogPage({ params }: PageProps<"/o/[orgSlug]/settings/audit-log">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  if (!can(ctx, "audit:read")) forbidden();
  const entries = await listRecentAuditLogs(ctx);

  return (
    <>
      <PageHeader title="Audit log" description="The 100 most recent administrative actions in this organization." />
      {entries.length === 0 ? (
        <EmptyState
          icon={ScrollTextIcon}
          title="No activity yet"
          description="Changes to brands, members and settings appear here."
        />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Target</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDateTime(entry.createdAt)}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{entry.action}</TableCell>
                  <TableCell className="text-muted-foreground">{entry.targetType}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
