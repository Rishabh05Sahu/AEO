import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatMoney } from "./funnel-table";

interface Tracking {
  sessions: number;
  aiVisitors: number;
  channels: { channel: string; sessions: number }[];
  engines: { engine: string; sessions: number }[];
  aiLandings: { path: string; sessions: number; conversions: number }[];
}

function Simple({ label, head, rows }: { label: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <Table aria-label={label}>
      <TableHeader>
        <TableRow>
          {head.map((h, i) => (
            <TableHead key={h} className={i ? "text-right" : undefined}>
              {h}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={String(r[0])}>
            {r.map((cell, i) => (
              <TableCell key={i} className={i ? "text-right tabular-nums" : "break-all"}>
                {typeof cell === "number" ? cell.toLocaleString("en-US") : cell}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** REV-03: visits by channel and, for AI assistants, by engine and landing page (landing-page conversion). */
export function TrafficTables({ tracking }: { tracking: Tracking }) {
  const share = (n: number) => (tracking.sessions ? `${((n / tracking.sessions) * 100).toFixed(1)}%` : "—");
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Simple
        label="Visits by channel"
        head={["Channel", "Visits", "Share"]}
        rows={tracking.channels.map((c) => [c.channel, c.sessions, share(c.sessions)])}
      />
      <Simple
        label="AI visits by assistant"
        head={["Assistant", "Visits"]}
        rows={tracking.engines.map((e) => [e.engine, e.sessions])}
      />
      <Simple
        label="AI landing pages"
        head={["AI landing page", "Visits", "Conversions"]}
        rows={tracking.aiLandings.map((l) => [l.path, l.sessions, l.conversions])}
      />
    </div>
  );
}

interface ContributionRow {
  kind: "page" | "engine";
  key: string;
  direct: number;
  assisted: number;
  revenue: Record<string, string>;
}

/** DIF-03/04: which pages and assistants the attributed leads came through, with their won revenue. */
export function ContributionTable({ rows }: { rows: ContributionRow[] }) {
  return (
    <Simple
      label="Contribution"
      head={["Landing page or assistant", "Direct leads", "Assisted leads", "Won revenue"]}
      rows={rows.map((r) => [
        `${r.kind === "engine" ? "Assistant: " : ""}${r.key}`,
        r.direct,
        r.assisted,
        formatMoney(r.revenue),
      ])}
    />
  );
}
