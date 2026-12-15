import type { ResultRow } from "@statwide/domain/results";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

/** Exact micros to a display amount, e.g. 4_500_000_000n INR → "INR 4,500.00". */
function money(micros: bigint, currency: string): string {
  const units = Number(micros / 10_000n) / 100;
  return `${currency} ${units.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const GROUP_LABEL = {
  ai: "AI assistants",
  paid: "Paid ads",
  organic: "Other sources",
  other: "Other sources",
} as const;

export { money };

export function ResultsTable({ rows, showOrders = false }: { rows: ResultRow[]; showOrders?: boolean }) {
  if (rows.length === 0)
    return <p className="text-sm text-muted-foreground">No visits, leads, orders or ad spend in this period.</p>;
  // A group heading goes before the first row of each group.
  // C1.7: cart and checkout columns appear once the website reports store steps.
  const showSteps = rows.some((r) => r.cartVisits > 0 || r.checkoutVisits > 0);
  const columns = 8 + (showOrders ? 3 : 0) + (showSteps ? 2 : 0);
  const firstOfGroup = new Set(
    rows.filter((r, i) => i === 0 || GROUP_LABEL[rows[i - 1]!.group] !== GROUP_LABEL[r.group]).map((r) => r.key),
  );
  return (
    <Table aria-label="Results by source">
      <TableHeader>
        <TableRow>
          <TableHead>Source</TableHead>
          <TableHead className="text-right">Visits</TableHead>
          {showSteps ? (
            <>
              <TableHead className="text-right">Added to cart</TableHead>
              <TableHead className="text-right">Checkout</TableHead>
            </>
          ) : null}
          <TableHead className="text-right">Leads</TableHead>
          <TableHead className="text-right">Qualified</TableHead>
          <TableHead className="text-right">Won</TableHead>
          {showOrders ? (
            <>
              <TableHead className="text-right">Orders</TableHead>
              <TableHead className="text-right">Revenue</TableHead>
            </>
          ) : null}
          <TableHead className="text-right">Ad spend</TableHead>
          <TableHead className="text-right">Cost per lead</TableHead>
          <TableHead className="text-right">Cost per won</TableHead>
          {showOrders ? <TableHead className="text-right">Cost per order</TableHead> : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.flatMap((r) => {
          const heading = GROUP_LABEL[r.group];
          const out = [];
          if (firstOfGroup.has(r.key)) {
            out.push(
              <TableRow key={`g-${heading}`}>
                <TableCell
                  colSpan={columns}
                  className="bg-muted/50 text-xs font-medium text-muted-foreground uppercase"
                >
                  {heading}
                </TableCell>
              </TableRow>,
            );
          }
          const spend = Object.entries(r.spend);
          out.push(
            <TableRow key={r.key} aria-label={`${r.label} results`}>
              <TableCell className="font-medium">{r.label}</TableCell>
              <TableCell className="text-right tabular-nums">{r.visits.toLocaleString("en-US")}</TableCell>
              {showSteps ? (
                <>
                  <TableCell className="text-right tabular-nums">{r.cartVisits.toLocaleString("en-US")}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.checkoutVisits.toLocaleString("en-US")}</TableCell>
                </>
              ) : null}
              <TableCell className="text-right tabular-nums">{r.leads.toLocaleString("en-US")}</TableCell>
              <TableCell className="text-right tabular-nums">{r.qualified.toLocaleString("en-US")}</TableCell>
              <TableCell className="text-right tabular-nums">{r.won.toLocaleString("en-US")}</TableCell>
              {showOrders ? (
                <>
                  <TableCell className="text-right tabular-nums">{r.orders.toLocaleString("en-US")}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {Object.entries(r.revenue)
                      .map(([c, m]) => money(m, c))
                      .join(" + ") || "—"}
                  </TableCell>
                </>
              ) : null}
              <TableCell className="text-right tabular-nums">
                {spend.length > 0
                  ? spend.map(([c, m]) => money(m, c)).join(" + ")
                  : r.group === "paid"
                    ? "No report"
                    : "No ad spend"}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {r.costPerLeadMicros !== null && r.currency ? money(r.costPerLeadMicros, r.currency) : "—"}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {r.costPerWonMicros !== null && r.currency ? money(r.costPerWonMicros, r.currency) : "—"}
              </TableCell>
              {showOrders ? (
                <TableCell className="text-right tabular-nums">
                  {r.costPerOrderMicros !== null && r.currency ? money(r.costPerOrderMicros, r.currency) : "—"}
                </TableCell>
              ) : null}
            </TableRow>,
          );
          return out;
        })}
      </TableBody>
    </Table>
  );
}
