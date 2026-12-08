import type { listRecentRuns } from "@acknowleg/domain/visibility";
import type { Route } from "next";
import Link from "next/link";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";

type Run = Awaited<ReturnType<typeof listRecentRuns>>[number];

const STATUS_VARIANT = {
  succeeded: "secondary",
  failed: "destructive",
  queued: "outline",
  running: "outline",
} as const;

function brandPosition(run: Run): string {
  if (!run.snapshot) return "—";
  const mention = run.snapshot.mentions.find((m) => m.competitorId === null);
  return mention ? `#${mention.position}` : "Not mentioned";
}

export function RecentRunsTable({ runs, basePath }: { runs: Run[]; basePath: string }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Prompt</TableHead>
          <TableHead>Engine</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Your brand</TableHead>
          <TableHead className="text-right">Sources</TableHead>
          <TableHead className="text-right">When</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {runs.map((run) => (
          <TableRow key={run.id}>
            <TableCell className="max-w-md whitespace-normal">
              {run.snapshot ? (
                <Link href={`${basePath}/answers/${run.snapshot.id}` as Route} className="hover:underline">
                  {run.prompt.text}
                </Link>
              ) : (
                run.prompt.text
              )}
              {run.errorMessage ? <p className="text-xs text-destructive">{run.errorMessage}</p> : null}
            </TableCell>
            <TableCell className="text-muted-foreground">{run.engine}</TableCell>
            <TableCell>
              <Badge variant={STATUS_VARIANT[run.status]}>{run.status}</Badge>
            </TableCell>
            <TableCell>{brandPosition(run)}</TableCell>
            <TableCell className="text-right tabular-nums">{run.snapshot?._count.citations ?? "—"}</TableCell>
            <TableCell className="text-right whitespace-nowrap text-muted-foreground">
              {formatDateTime(run.createdAt)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
