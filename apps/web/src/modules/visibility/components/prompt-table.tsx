import type { VisibilityOverview } from "@acknowleg/domain/visibility";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatPercent } from "@/shared/utilities/format";

/** Per-prompt visibility, weakest first: where the brand is losing buyer questions. */
export function PromptTable({ prompts }: { prompts: VisibilityOverview["prompts"] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Prompt</TableHead>
          <TableHead className="text-right">Answers</TableHead>
          <TableHead className="text-right">You mentioned</TableHead>
          <TableHead className="text-right">Avg. position</TableHead>
          <TableHead>Leading competitor</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {prompts.map((row) => (
          <TableRow key={row.promptId}>
            <TableCell className="max-w-md whitespace-normal">{row.text}</TableCell>
            <TableCell className="text-right tabular-nums">{row.answers}</TableCell>
            <TableCell className="text-right tabular-nums">{formatPercent(row.brandMentionRate)}</TableCell>
            <TableCell className="text-right tabular-nums">
              {row.brandAveragePosition ? `#${row.brandAveragePosition.toFixed(1)}` : "—"}
            </TableCell>
            <TableCell className="text-muted-foreground">{row.topCompetitor ?? "—"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
