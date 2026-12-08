import { conflict, isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { parseDelimited } from "./csv";
import { columnInputSchema, columnKey, SHEET_LIMITS, SHEET_TEMPLATES } from "./sheets.schema";

export async function requireSheet(tx: Tx, ctx: TenantContext, brandId: string, sheetId: string) {
  await requireBrand(tx, ctx, brandId);
  const sheet = isUuid(sheetId) ? await tx.sheet.findFirst({ where: { id: sheetId, brandId } }) : null;
  if (!sheet) throw notFound("Sheet");
  return sheet;
}

async function insertColumn(
  tx: Tx,
  organizationId: string,
  sheetId: string,
  input: z.output<typeof columnInputSchema>,
) {
  const existing = await tx.sheetColumn.findMany({ where: { sheetId }, select: { key: true } });
  if (existing.length >= SHEET_LIMITS.columns) throw conflict(`A sheet has at most ${SHEET_LIMITS.columns} columns`);
  const key = columnKey(input.name);
  if (existing.some((c) => c.key === key)) throw conflict(`A column named "${input.name}" already exists`);
  if (input.kind === "ai") {
    const unknown = input.inputKeys.filter((k) => !existing.some((c) => c.key === k));
    if (unknown.length) throw validationFailed(`Unknown input columns: ${unknown.join(", ")}`);
    if (input.skillId && !(await tx.skill.findFirst({ where: { id: input.skillId, archived: false } }))) {
      throw validationFailed("Unknown skill");
    }
  }
  return tx.sheetColumn.create({
    data: {
      organizationId,
      sheetId,
      key,
      name: input.name,
      kind: input.kind,
      position: existing.length,
      ...(input.kind === "ai"
        ? { instruction: input.instruction, inputKeys: input.inputKeys, skillId: input.skillId ?? null }
        : {}),
    },
  });
}

/** COL-01/06: a sheet, empty or from a template's columns. */
export async function createSheet(ctx: TenantContext, brandId: string, input: unknown) {
  assertPermission(ctx, "sheet:write");
  const data = parseInput(
    z.object({ name: z.string().trim().min(3).max(100), template: z.string().optional() }),
    input,
  );
  const template = data.template ? SHEET_TEMPLATES[data.template] : undefined;
  if (data.template && !template) throw validationFailed("Unknown template");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const sheet = await tx.sheet.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        name: data.name,
        template: data.template ?? null,
        createdById: ctx.userId,
      },
    });
    for (const column of template?.columns ?? [{ kind: "input" as const, name: "Item" }]) {
      await insertColumn(tx, ctx.organizationId, sheet.id, columnInputSchema.parse(column));
    }
    await recordAudit(tx, ctx, { action: "sheet.created", targetType: "sheet", targetId: sheet.id });
    return sheet;
  });
}

export async function addColumn(ctx: TenantContext, brandId: string, sheetId: string, input: unknown) {
  assertPermission(ctx, "sheet:write");
  const data = parseInput(columnInputSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    const sheet = await requireSheet(tx, ctx, brandId, sheetId);
    return insertColumn(tx, ctx.organizationId, sheet.id, data);
  });
}

/**
 * Adds rows from pasted CSV/TSV. The first line names the input columns (by name or key); unknown
 * headers are rejected so data never lands in the wrong column.
 */
export async function importRows(ctx: TenantContext, brandId: string, sheetId: string, text: string) {
  assertPermission(ctx, "sheet:write");
  const [header, ...lines] = parseDelimited(text);
  if (!header || lines.length === 0) throw validationFailed("Paste a header line and at least one row");
  return withTenant(ctx.organizationId, async (tx) => {
    const sheet = await requireSheet(tx, ctx, brandId, sheetId);
    const inputs = await tx.sheetColumn.findMany({ where: { sheetId, kind: "input" } });
    const keys = header.map(
      (h) => inputs.find((c) => c.name.toLowerCase() === h.toLowerCase() || c.key === columnKey(h))?.key,
    );
    const unknown = header.filter((_, i) => !keys[i]);
    if (unknown.length)
      throw validationFailed(`Unknown columns: ${unknown.join(", ")}. Add them as input columns first.`);
    const existing = await tx.sheetRow.count({ where: { sheetId } });
    if (existing + lines.length > SHEET_LIMITS.rows) throw conflict(`A sheet holds at most ${SHEET_LIMITS.rows} rows`);
    await tx.sheetRow.createMany({
      data: lines.map((line, i) => ({
        organizationId: ctx.organizationId,
        sheetId: sheet.id,
        position: existing + i,
        values: Object.fromEntries(keys.map((key, j) => [key!, (line[j] ?? "").slice(0, 2000)])),
      })),
    });
    await tx.sheet.update({ where: { id: sheet.id }, data: { updatedAt: new Date() } });
    return { added: lines.length };
  });
}

export async function deleteSheet(ctx: TenantContext, brandId: string, sheetId: string) {
  assertPermission(ctx, "sheet:write");
  await withTenant(ctx.organizationId, async (tx) => {
    const sheet = await requireSheet(tx, ctx, brandId, sheetId);
    await tx.sheet.delete({ where: { id: sheet.id } });
    await recordAudit(tx, ctx, { action: "sheet.deleted", targetType: "sheet", targetId: sheet.id });
  });
}
