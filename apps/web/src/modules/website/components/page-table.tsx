import { PAGE_TYPE_LABELS, type PageInventory, type PageType } from "@acknowleg/domain/website";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDate } from "@/shared/utilities/format";

export function PageTable({ pages }: { pages: PageInventory["pages"] }) {
  if (pages.length === 0) return <p className="text-sm text-muted-foreground">No pages of this type.</p>;
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Page</TableHead>
            <TableHead>Type (from URL)</TableHead>
            <TableHead>Last modified (per sitemap)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {pages.map((page) => (
            <TableRow key={page.id}>
              <TableCell className="max-w-xl truncate">
                <a href={page.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline">
                  {displayUrl(page.url)}
                </a>
              </TableCell>
              <TableCell>
                <Badge variant="secondary">{PAGE_TYPE_LABELS[page.pageType as PageType] ?? page.pageType}</Badge>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {page.lastModified ? formatDate(page.lastModified) : "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//, "");
}
