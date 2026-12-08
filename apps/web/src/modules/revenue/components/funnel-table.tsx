import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

type Money = Record<string, string>;
interface Stage {
  leads: number;
  qualified: number;
  wonDeals: number;
  pipeline: Money;
  revenue: Money;
}

/** "USD 12,000.00 · EUR 500.00"; amounts in different currencies are listed, never added. */
export function formatMoney(money: Money) {
  const entries = Object.entries(money);
  if (!entries.length) return "—";
  return entries
    .map(([currency, amount]) => `${currency} ${Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}`)
    .join(" · ");
}

const ROWS: [string, (s: Stage) => string][] = [
  ["Leads", (s) => s.leads.toLocaleString("en-US")],
  ["Qualified (stage beyond lead, or has a deal)", (s) => s.qualified.toLocaleString("en-US")],
  ["Open pipeline", (s) => formatMoney(s.pipeline)],
  ["Won deals", (s) => s.wonDeals.toLocaleString("en-US")],
  ["Closed revenue", (s) => formatMoney(s.revenue)],
];

/** DIF-02: each attribution class in its own column; there is deliberately no "AI total". */
export function FunnelTable({
  byClass,
  all,
}: {
  byClass: Record<"direct" | "assisted" | "influenced", Stage>;
  all: Stage;
}) {
  const columns = [
    ["Direct", byClass.direct],
    ["Assisted", byClass.assisted],
    ["Influenced", byClass.influenced],
    ["All leads (for scale)", all],
  ] as const;
  return (
    <div className="overflow-x-auto">
      <Table aria-label="AI revenue funnel">
        <TableHeader>
          <TableRow>
            <TableHead>Stage</TableHead>
            {columns.map(([label]) => (
              <TableHead key={label} className="text-right">
                {label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {ROWS.map(([label, value]) => (
            <TableRow key={label}>
              <TableCell>{label}</TableCell>
              {columns.map(([column, stage]) => (
                <TableCell key={column} className="text-right tabular-nums">
                  {value(stage)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
