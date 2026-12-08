import type { VisibilityOverview } from "@acknowleg/domain/visibility";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

const OWNER_LABELS = { brand: "Your site", competitor: "Competitor", other: "Third party" } as const;

export function TopDomains({ domains }: { domains: VisibilityOverview["topDomains"] }) {
  if (domains.length === 0) return <p className="text-sm text-muted-foreground">No sources cited yet.</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Domain</TableHead>
          <TableHead>Type</TableHead>
          <TableHead className="text-right">Citations</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {domains.map((domain) => (
          <TableRow key={domain.domain}>
            <TableCell className="font-medium">{domain.domain}</TableCell>
            <TableCell>
              <Badge variant={domain.owner === "brand" ? "default" : "outline"}>{OWNER_LABELS[domain.owner]}</Badge>
            </TableCell>
            <TableCell className="text-right tabular-nums">{domain.citations}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
