import type { VisibilityOverview } from "@acknowleg/domain/visibility";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatPercent } from "@/shared/utilities/format";

/** Brand versus competitors, sorted by mention rate. */
export function EntityTable({ entities }: { entities: VisibilityOverview["entities"] }) {
  const rows = [...entities].sort((a, b) => b.mentionRate - a.mentionRate);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Brand</TableHead>
          <TableHead className="w-1/3">Mention rate</TableHead>
          <TableHead className="text-right">Share of voice</TableHead>
          <TableHead className="text-right">Avg. position</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((entity) => (
          <TableRow key={entity.competitorId ?? "brand"}>
            <TableCell className="font-medium">
              {entity.name} {entity.competitorId === null ? <Badge variant="secondary">You</Badge> : null}
            </TableCell>
            <TableCell>
              <div className="flex items-center gap-2">
                <div className="h-2 flex-1 rounded-full bg-muted" aria-hidden>
                  <div className="h-2 rounded-full bg-primary" style={{ width: formatPercent(entity.mentionRate) }} />
                </div>
                <span className="w-10 text-right tabular-nums">{formatPercent(entity.mentionRate)}</span>
              </div>
            </TableCell>
            <TableCell className="text-right tabular-nums">{formatPercent(entity.shareOfVoice)}</TableCell>
            <TableCell className="text-right tabular-nums">
              {entity.averagePosition ? `#${entity.averagePosition.toFixed(1)}` : "—"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
