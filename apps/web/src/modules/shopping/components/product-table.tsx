import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

interface Row {
  id: string;
  title: string;
  status: string;
  url: string | null;
  price: { min: string; max: string | null; currency: string | null } | null;
  answers: number;
  engines: string[];
  cited: number;
  bestPosition: number | null;
  askedAbout: number;
  recognizedWhenAsked: number;
  priceChecked: number;
  mismatches: number;
  issues: { code: string; severity: "high" | "medium" | "low"; problem: string; fix: string }[];
}

const price = (p: Row["price"]) =>
  p ? `${p.currency ?? ""} ${p.min}${p.max && p.max !== p.min ? `–${p.max}` : ""}`.trim() : "—";

/**
 * SHP-03/04: per product — unprompted appearances (recognised, not echoed from the question), links,
 * placement, whether assistants knew it when asked by name, and price accuracy.
 */
export function ProductTable({ rows }: { rows: Row[] }) {
  return (
    <div className="overflow-x-auto">
      <Table aria-label="Products in AI answers">
        <TableHeader>
          <TableRow>
            <TableHead>Product</TableHead>
            <TableHead className="text-right">Unprompted answers</TableHead>
            <TableHead>Engines</TableHead>
            <TableHead className="text-right">Linked</TableHead>
            <TableHead className="text-right">Best position</TableHead>
            <TableHead className="text-right">Known when asked</TableHead>
            <TableHead className="text-right">Price accuracy</TableHead>
            <TableHead>Listing</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell>
                <div className="font-medium">
                  {r.url ? (
                    <a href={r.url} target="_blank" rel="noreferrer noopener" className="underline">
                      {r.title}
                    </a>
                  ) : (
                    r.title
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  {price(r.price)}
                  {r.status !== "active" ? ` · ${r.status}` : ""}
                </div>
              </TableCell>
              <TableCell className="text-right tabular-nums">{r.answers}</TableCell>
              <TableCell className="text-xs">{r.engines.join(", ") || "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{r.cited}</TableCell>
              <TableCell className="text-right tabular-nums">{r.bestPosition ?? "—"}</TableCell>
              <TableCell className="text-right tabular-nums">
                {r.askedAbout ? `${r.recognizedWhenAsked}/${r.askedAbout}` : "—"}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {r.priceChecked ? `${r.priceChecked - r.mismatches}/${r.priceChecked} correct` : "—"}
              </TableCell>
              <TableCell>
                {r.issues.length ? (
                  <details>
                    <summary className="cursor-pointer">
                      <Badge variant={r.issues.some((i) => i.severity === "high") ? "destructive" : "outline"}>
                        {r.issues.length} to fix
                      </Badge>
                    </summary>
                    <ul className="mt-1 space-y-1 text-xs">
                      {r.issues.map((i) => (
                        <li key={i.code}>
                          <span className="font-medium">{i.problem}.</span> {i.fix}.
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : r.status === "active" ? (
                  <span className="text-xs text-muted-foreground">OK</span>
                ) : (
                  <span className="text-xs text-muted-foreground">not for sale</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
