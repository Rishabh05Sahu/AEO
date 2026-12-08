import type { VisibilityOverview } from "@acknowleg/domain/visibility";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatPercent } from "@/shared/utilities/format";

/** Visibility per prompt topic, weakest first: the themes of buyer questions the brand is losing. */
export function TopicTable({ topics }: { topics: VisibilityOverview["topics"] }) {
  return (
    <Table aria-label="Visibility by topic">
      <TableHeader>
        <TableRow>
          <TableHead>Topic</TableHead>
          <TableHead className="text-right">Prompts</TableHead>
          <TableHead className="text-right">Answers</TableHead>
          <TableHead className="text-right">You mentioned</TableHead>
          <TableHead className="text-right">Avg. position</TableHead>
          <TableHead>Leading competitor</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {topics.map((row) => (
          <TableRow key={row.topicId ?? "none"}>
            <TableCell className={row.topicId ? "font-medium" : "text-muted-foreground"}>{row.name}</TableCell>
            <TableCell className="text-right tabular-nums">{row.prompts}</TableCell>
            <TableCell className="text-right tabular-nums">{row.answers}</TableCell>
            <TableCell className="text-right tabular-nums">{formatPercent(row.brandMentionRate)}</TableCell>
            <TableCell className="text-right tabular-nums">
              {row.brandAveragePosition ? `#${row.brandAveragePosition.toFixed(1)}` : "—"}
            </TableCell>
            <TableCell>{row.topCompetitor ?? "—"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
