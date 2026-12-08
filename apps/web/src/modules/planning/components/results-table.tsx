import type { getProject } from "@acknowleg/domain/opportunities";
import { MIN_MEASURED_ANSWERS } from "@acknowleg/domain/opportunities";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";

type Result = Awaited<ReturnType<typeof getProject>>["results"][number];

const pct = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)}%`);

/** AGT-24: baseline vs now, same definition and window, with the answers behind each value. */
export function ResultsTable({ results }: { results: Result[] }) {
  if (results.length === 0) return <p className="text-sm text-muted-foreground">No metrics tracked.</p>;
  return (
    <Table aria-label="Results">
      <TableHeader>
        <TableRow>
          <TableHead>Metric</TableHead>
          <TableHead className="text-right">Baseline</TableHead>
          <TableHead className="text-right">Now</TableHead>
          <TableHead className="text-right">Change</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {results.map((r) => (
          <TableRow key={r.id}>
            <TableCell className="max-w-xs whitespace-normal">
              {r.label}
              <span className="block text-xs text-muted-foreground">
                {r.windowDays}-day window · baseline {formatDateTime(r.baselineAt)}
              </span>
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {pct(r.baselineValue)}
              <span className="block text-xs text-muted-foreground">{r.baselineAnswers} answers</span>
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {pct(r.currentValue)}
              <span className="block text-xs text-muted-foreground">{r.currentAnswers} answers</span>
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {r.change === null ? (
                <span className="text-xs text-muted-foreground">Needs {MIN_MEASURED_ANSWERS}+ answers in both</span>
              ) : (
                `${r.change > 0 ? "+" : ""}${Math.round(r.change * 100)} pts`
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
