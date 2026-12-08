import type { VisibilityOverview } from "@acknowleg/domain/visibility";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatPercent } from "@/shared/utilities/format";
import { collectionMethodLabel } from "../collection-method";

/** Brand visibility per answer engine. Rows with different collection methods are not like-for-like. */
export function EngineTable({ engines }: { engines: VisibilityOverview["engines"] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Engine</TableHead>
          <TableHead>How collected</TableHead>
          <TableHead className="text-right">Answers</TableHead>
          <TableHead className="text-right">You mentioned</TableHead>
          <TableHead className="text-right">Share of voice</TableHead>
          <TableHead className="text-right">Avg. position</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {engines.map((row) => (
          <TableRow key={`${row.engine}-${row.collectionMethod}`}>
            <TableCell className="font-medium">{row.engine}</TableCell>
            <TableCell>
              <Badge variant={row.collectionMethod === "fixture" ? "destructive" : "outline"}>
                {collectionMethodLabel(row.collectionMethod)}
              </Badge>
            </TableCell>
            <TableCell className="text-right tabular-nums">{row.answers}</TableCell>
            <TableCell className="text-right tabular-nums">{formatPercent(row.brandMentionRate)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatPercent(row.brandShareOfVoice)}</TableCell>
            <TableCell className="text-right tabular-nums">
              {row.brandAveragePosition ? `#${row.brandAveragePosition.toFixed(1)}` : "—"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
