import { languageLabel } from "@statwide/domain/languages";
import type { VisibilityOverview } from "@statwide/domain/visibility";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatPercent } from "@/shared/utilities/format";

/** A7: brand visibility per country × language, from the prompts tracked in each market. */
export function MarketTable({ markets }: { markets: VisibilityOverview["markets"] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Market</TableHead>
          <TableHead className="text-right">Prompts</TableHead>
          <TableHead className="text-right">Answers</TableHead>
          <TableHead className="text-right">You mentioned</TableHead>
          <TableHead className="text-right">Share of voice</TableHead>
          <TableHead className="text-right">Avg. position</TableHead>
          <TableHead>Most mentioned competitor</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {markets.map((row) => (
          <TableRow key={`${row.country}-${row.language}`}>
            <TableCell className="font-medium whitespace-nowrap">
              {row.country} · {languageLabel(row.language)}
            </TableCell>
            <TableCell className="text-right tabular-nums">{row.prompts}</TableCell>
            <TableCell className="text-right tabular-nums">{row.answers}</TableCell>
            <TableCell className="text-right tabular-nums">
              {row.answers ? formatPercent(row.brandMentionRate) : "—"}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {row.answers ? formatPercent(row.brandShareOfVoice) : "—"}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {row.brandAveragePosition ? `#${row.brandAveragePosition.toFixed(1)}` : "—"}
            </TableCell>
            <TableCell>{row.leadingCompetitor ?? "—"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
