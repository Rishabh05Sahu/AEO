import type { listContentDocuments } from "@acknowleg/domain/content";
import type { Route } from "next";
import Link from "next/link";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";

type Doc = Awaited<ReturnType<typeof listContentDocuments>>["documents"][number];

export const STATUS_LABEL: Record<string, string> = { draft: "Draft", in_review: "In review", approved: "Approved" };
const TYPE_LABEL: Record<string, string> = {
  article: "Article",
  faq: "FAQ",
  comparison: "Comparison",
  landing: "Landing page",
};

export function DocumentTable({ basePath, documents }: { basePath: string; documents: Doc[] }) {
  if (documents.length === 0) return <p className="text-sm text-muted-foreground">No content yet.</p>;
  return (
    <Table aria-label="Content">
      <TableHeader>
        <TableRow>
          <TableHead>Title</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Score</TableHead>
          <TableHead>Published</TableHead>
          <TableHead>Updated</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {documents.map((d) => (
          <TableRow key={d.id}>
            <TableCell className="max-w-md whitespace-normal">
              <Link href={`${basePath}/${d.id}` as Route} className="font-medium underline-offset-4 hover:underline">
                {d.title}
              </Link>
              <span className="block text-xs text-muted-foreground">{TYPE_LABEL[d.type]}</span>
            </TableCell>
            <TableCell>
              <Badge variant={d.status === "approved" ? "default" : "outline"}>{STATUS_LABEL[d.status]}</Badge>
              {d.generationStatus === "queued" || d.generationStatus === "running" ? (
                <span className="ml-2 text-xs text-muted-foreground">Writing…</span>
              ) : null}
            </TableCell>
            <TableCell className="text-right tabular-nums">{d.latest ? d.latest.score : "—"}</TableCell>
            <TableCell className="text-sm">
              {d.published?.remoteUrl ? (
                <a href={d.published.remoteUrl} target="_blank" rel="noreferrer noopener" className="underline">
                  {d.published.remoteStatus}
                </a>
              ) : (
                "—"
              )}
            </TableCell>
            <TableCell className="text-sm text-muted-foreground">{formatDateTime(d.updatedAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
