import { getCellWriter } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { requireBrand } from "../brands/brand.service";
import { toCsv } from "./csv";
import { requireSheet } from "./sheet.service";
import { SHEET_TEMPLATES } from "./sheets.schema";

export const PAGE_SIZE = 100;
export interface SheetFilter {
  /** Rows whose cell in this AI column has this status. */
  columnId?: string;
  status?: "done" | "failed" | "skipped" | "pending";
  /** Text contained in any cell or value (case-insensitive). */
  text?: string;
}

export async function listSheets(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const sheets = await tx.sheet.findMany({
      where: { brandId },
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { rows: true } } },
    });
    const templates = Object.entries(SHEET_TEMPLATES).map(([key, t]) => ({
      key,
      name: t.name,
      description: t.description,
    }));
    return { sheets, templates };
  });
}

/** Loads rows (with their AI cells) matching a filter, in position order. */
async function loadRows(ctx: TenantContext, brandId: string, sheetId: string, filter: SheetFilter) {
  return withTenant(ctx.organizationId, async (tx) => {
    const sheet = await requireSheet(tx, ctx, brandId, sheetId);
    const columns = await tx.sheetColumn.findMany({ where: { sheetId }, orderBy: { position: "asc" } });
    const rows = await tx.sheetRow.findMany({
      where: {
        sheetId,
        ...(filter.columnId && filter.status
          ? { cells: { some: { columnId: filter.columnId, status: filter.status } } }
          : {}),
      },
      orderBy: { position: "asc" },
      include: { cells: true },
    });
    const text = filter.text?.toLowerCase();
    const cellsOf = (row: (typeof rows)[number]) => new Map(row.cells.map((c) => [c.columnId, c]));
    const visible = text
      ? rows.filter((r) =>
          [...Object.values(r.values as Record<string, string>), ...r.cells.map((c) => c.value ?? "")].some((v) =>
            v.toLowerCase().includes(text),
          ),
        )
      : rows;
    return {
      sheet,
      columns,
      rows: visible.map((r) => ({ ...r, values: r.values as Record<string, string>, cellMap: cellsOf(r) })),
      total: rows.length,
    };
  });
}

export async function getSheet(
  ctx: TenantContext,
  brandId: string,
  sheetId: string,
  filter: SheetFilter = {},
  page = 0,
) {
  assertPermission(ctx, "brand:read");
  const data = await loadRows(ctx, brandId, sheetId, filter);
  const [stats, runs, skills] = await withTenant(ctx.organizationId, (tx) =>
    Promise.all([
      tx.sheetCell.groupBy({ by: ["columnId", "status"], where: { sheetId }, _count: { _all: true } }),
      tx.sheetRun.findMany({ where: { sheetId }, orderBy: { createdAt: "desc" }, take: 10 }),
      tx.skill.findMany({ where: { archived: false }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]),
  );
  return {
    ...data,
    rows: data.rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    matching: data.rows.length,
    page,
    stats: stats.map((s) => ({ columnId: s.columnId, status: s.status, count: s._count._all })),
    runs,
    skills,
    writerAvailable: getCellWriter() !== null,
  };
}

/** COL-09: CSV or JSON of the rows matching the filter; every column, with each AI cell's status. */
export async function exportSheet(
  ctx: TenantContext,
  brandId: string,
  sheetId: string,
  format: "csv" | "json",
  filter: SheetFilter = {},
) {
  assertPermission(ctx, "brand:read");
  const { sheet, columns, rows } = await loadRows(ctx, brandId, sheetId, filter);
  const ai = columns.filter((c) => c.kind === "ai");
  const header = [...columns.map((c) => c.key), ...ai.map((c) => `${c.key}__status`)];
  const records = rows.map((r) => [
    ...columns.map((c) => (c.kind === "input" ? (r.values[c.key] ?? "") : (r.cellMap.get(c.id)?.value ?? ""))),
    ...ai.map((c) => r.cellMap.get(c.id)?.status ?? "empty"),
  ]);
  const body =
    format === "csv"
      ? toCsv(header, records)
      : JSON.stringify(
          records.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]]))),
          null,
          2,
        );
  return { filename: `${sheet.name.replace(/[^\w-]+/g, "_").slice(0, 60) || "sheet"}.${format}`, body };
}
