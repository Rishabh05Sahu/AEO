import type { CrawlerAccessResult } from "@acknowleg/domain/crawler-access";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

const PURPOSE_LABELS: Record<string, string> = {
  training: "Model training",
  search: "AI search",
  user_request: "User-initiated fetch",
  search_engine: "Search engine",
};

export function CrawlerAccessTable({ crawlers }: { crawlers: CrawlerAccessResult["crawlers"] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Crawler</TableHead>
          <TableHead>Operator</TableHead>
          <TableHead>Purpose</TableHead>
          <TableHead>Homepage access</TableHead>
          <TableHead>Deciding rule</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {crawlers.map((crawler) => (
          <TableRow key={crawler.token}>
            <TableCell className="font-mono text-xs">{crawler.token}</TableCell>
            <TableCell>{crawler.operator}</TableCell>
            <TableCell className="text-muted-foreground">
              {PURPOSE_LABELS[crawler.purpose] ?? crawler.purpose}
            </TableCell>
            <TableCell>
              <Badge variant={crawler.allowed ? "secondary" : "destructive"}>
                {crawler.allowed ? "Allowed" : "Blocked"}
              </Badge>
            </TableCell>
            <TableCell className="font-mono text-xs text-muted-foreground">
              {crawler.rule ?? (crawler.matchedGroup === "none" ? "No matching group" : "No matching rule")}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
