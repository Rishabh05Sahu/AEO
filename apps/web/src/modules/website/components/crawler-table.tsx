import type { CrawlerSummary } from "@acknowleg/domain/crawler-analytics";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

const PURPOSE: Record<string, string> = {
  training: "Model training",
  search: "AI search",
  user_request: "User-triggered",
  search_engine: "Search engine",
};

function verification(c: CrawlerSummary): string {
  if (!c.verifiable) return "Operator publishes no IP ranges";
  const unchecked = c.hits - c.verified - c.notInRanges;
  const parts = [`${c.verified} verified`];
  if (c.notInRanges) parts.push(`${c.notInRanges} from other IPs (likely spoofed)`);
  if (unchecked) parts.push(`${unchecked} unchecked (ranges unavailable)`);
  return parts.join(" · ");
}

/** Requests per AI crawler with verification against published IP ranges and their most-read pages. */
export function CrawlerTable({ crawlers }: { crawlers: CrawlerSummary[] }) {
  if (crawlers.length === 0) return null;
  return (
    <Table aria-label="AI crawlers">
      <TableHeader>
        <TableRow>
          <TableHead>Crawler</TableHead>
          <TableHead className="text-right">Requests</TableHead>
          <TableHead>Verification</TableHead>
          <TableHead className="text-right">Errors</TableHead>
          <TableHead>Most-read pages</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {crawlers.map((c) => (
          <TableRow key={c.crawler}>
            <TableCell>
              <span className="font-medium">{c.crawler}</span>
              <span className="block text-xs text-muted-foreground">
                {c.operator} · {PURPOSE[c.purpose] ?? c.purpose} ·{" "}
                {c.firstDay === c.lastDay ? c.firstDay : `${c.firstDay} – ${c.lastDay}`}
              </span>
            </TableCell>
            <TableCell className="text-right tabular-nums">{c.hits}</TableCell>
            <TableCell className="text-sm whitespace-normal">{verification(c)}</TableCell>
            <TableCell className="text-right tabular-nums">{c.errors}</TableCell>
            <TableCell className="max-w-xs text-xs whitespace-normal text-muted-foreground">
              {c.topPaths
                .slice(0, 3)
                .map((p) => `${p.path} (${p.hits})`)
                .join(", ")}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
