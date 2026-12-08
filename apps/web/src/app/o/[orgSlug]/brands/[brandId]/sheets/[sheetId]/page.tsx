import { estimateColumnRun, getSheet, PAGE_SIZE, type SheetFilter } from "@acknowleg/domain/sheets";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { AiColumnPanel } from "@/modules/sheets/components/ai-column-panel";
import { SheetForms } from "@/modules/sheets/components/sheet-forms";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

export const metadata: Metadata = { title: "Sheet" };
const STATUSES = ["done", "failed", "skipped", "pending"] as const;

export default async function SheetPage({
  params,
  searchParams,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/sheets/[sheetId]">) {
  const { orgSlug, brandId, sheetId } = await params;
  const query = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const [columnId, status] = (one(query.cell) ?? "").split(":");
  const filter: SheetFilter = {
    columnId: columnId || undefined,
    status: STATUSES.find((s) => s === status),
    text: one(query.q),
  };
  const page = Math.max(0, Number(one(query.page) ?? 0) || 0);
  const sheet = await getSheet(ctx, brand.id, sheetId, filter, page);
  const ai = sheet.columns.filter((c) => c.kind === "ai");
  const estimates = await Promise.all(ai.map((c) => estimateColumnRun(ctx, brand.id, sheetId, c.id)));
  const running = sheet.runs.some((r) => r.status === "queued" || r.status === "running");
  const base = `/o/${orgSlug}/brands/${brand.id}/sheets/${sheetId}`;
  const filterQuery = new URLSearchParams({
    ...(one(query.cell) ? { cell: one(query.cell)! } : {}),
    ...(filter.text ? { q: filter.text } : {}),
  });
  const canWrite = can(ctx, "sheet:write");

  return (
    <div className="space-y-6">
      {running ? <AutoRefresh /> : null}
      <Link href={`/o/${orgSlug}/brands/${brand.id}/sheets` as Route} className="text-sm underline">
        All sheets
      </Link>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {sheet.sheet.name} · {sheet.total} rows
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {ai.map((column, i) => (
            <AiColumnPanel
              key={column.id}
              orgSlug={orgSlug}
              brandId={brand.id}
              sheet={sheet}
              column={column}
              estimate={estimates[i]!}
              canRun={canWrite && can(ctx, "agent:run") && sheet.writerAvailable}
            />
          ))}
          <form className="flex flex-wrap items-end gap-2 text-sm" aria-label="Filter rows">
            <label className="grid gap-1">
              Status
              <select
                name="cell"
                defaultValue={one(query.cell) ?? ""}
                className="h-9 rounded-md border border-input bg-transparent px-2"
              >
                <option value="">Any</option>
                {ai.flatMap((c) =>
                  STATUSES.map((s) => (
                    <option key={`${c.id}:${s}`} value={`${c.id}:${s}`}>
                      {c.name}: {s}
                    </option>
                  )),
                )}
              </select>
            </label>
            <label className="grid gap-1">
              Contains
              <Input name="q" defaultValue={filter.text} className="w-48" />
            </label>
            <Button type="submit" variant="outline" size="sm">
              Filter
            </Button>
            <a href={`${base}/export?format=csv&${filterQuery}`} className="underline">
              Export CSV
            </a>
            <a href={`${base}/export?format=json&${filterQuery}`} className="underline">
              Export JSON
            </a>
            <span className="text-muted-foreground">{sheet.matching} matching rows</span>
          </form>
          <div className="overflow-x-auto">
            <Table aria-label="Rows">
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  {sheet.columns.map((c) => (
                    <TableHead key={c.id}>{c.name}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {sheet.rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-xs text-muted-foreground">{row.position + 1}</TableCell>
                    {sheet.columns.map((c) => {
                      if (c.kind === "input")
                        return (
                          <TableCell key={c.id} className="max-w-xs whitespace-normal">
                            {row.values[c.key]}
                          </TableCell>
                        );
                      const cell = row.cellMap.get(c.id);
                      return (
                        <TableCell key={c.id} className="max-w-md whitespace-normal">
                          {cell?.status === "done" ? (
                            cell.value
                          ) : (
                            <Badge
                              variant={cell?.status === "failed" ? "destructive" : "outline"}
                              title={cell?.errorMessage ?? undefined}
                            >
                              {cell?.status ?? "empty"}
                            </Badge>
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex gap-3 text-sm">
            {page > 0 ? (
              <Link href={`${base}?${filterQuery}&page=${page - 1}` as Route} className="underline">
                Previous
              </Link>
            ) : null}
            {(page + 1) * PAGE_SIZE < sheet.matching ? (
              <Link href={`${base}?${filterQuery}&page=${page + 1}` as Route} className="underline">
                Next
              </Link>
            ) : null}
          </div>
        </CardContent>
      </Card>
      {canWrite ? <SheetForms orgSlug={orgSlug} brandId={brand.id} sheet={sheet} /> : null}
    </div>
  );
}
