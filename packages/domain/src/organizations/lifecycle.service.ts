import { conflict, createLogger, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { PAID_STATUSES } from "../billing/plans";

const log = createLogger("organization-lifecycle");

/** Credentials and one-time secrets never leave the database, even for the owner. */
const SECRET_COLUMN = /secret|password|token_hash|key_hash|request_hash/i;
/** Internal bookkeeping with no customer meaning. */
const SKIPPED_TABLES = new Set(["idempotency_records"]);

type Row = Record<string, unknown>;

/** JSON-safe values: bigint as string, bytes as base64. */
function jsonSafe(_key: string, value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString("base64");
  return value;
}

/**
 * Everything stored for the organization, table by table (DPDP/GDPR access and portability). Tables
 * are discovered from the schema, so new tenant tables are included automatically; RLS still limits
 * every query to this organization.
 */
export async function exportOrganizationData(ctx: TenantContext): Promise<string> {
  assertPermission(ctx, "org:export");
  const data = await withTenant(ctx.organizationId, async (tx) => {
    const columns = await tx.$queryRaw<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name IN (SELECT table_name FROM information_schema.columns
                           WHERE table_schema = 'public' AND column_name = 'organization_id')
      ORDER BY table_name, ordinal_position`;
    const byTable = new Map<string, string[]>();
    for (const { table_name, column_name } of columns) {
      if (SKIPPED_TABLES.has(table_name) || SECRET_COLUMN.test(column_name)) continue;
      byTable.set(table_name, [...(byTable.get(table_name) ?? []), column_name]);
    }
    const tables: Record<string, Row[]> = {};
    for (const [table, names] of byTable) {
      // Identifiers come from information_schema (not user input) and are quoted.
      const list = names.map((name) => `"${name.replaceAll('"', '""')}"`).join(", ");
      tables[table] = await tx.$queryRawUnsafe<Row[]>(
        `SELECT ${list} FROM "${table}" WHERE organization_id = $1::uuid`,
        ctx.organizationId,
      );
    }
    const organization = await tx.organization.findUniqueOrThrow({ where: { id: ctx.organizationId } });
    return { organization, tables };
  });
  log.info({ organizationId: ctx.organizationId, userId: ctx.userId }, "organization data exported");
  return JSON.stringify(
    {
      format: "acknowleg-organization-export",
      version: 1,
      exportedAt: new Date().toISOString(),
      note: "Credentials (connection secrets, API key and invitation hashes) are never exported.",
      ...data,
    },
    jsonSafe,
    2,
  );
}

/**
 * Permanently deletes the organization and everything that belongs to it (every tenant table
 * cascades from organizations). Owners only; the name must be typed back, and a paid plan must be
 * cancelled first so Paddle does not keep charging for a deleted workspace.
 */
export async function deleteOrganization(ctx: TenantContext, confirmation: unknown): Promise<void> {
  assertPermission(ctx, "org:delete");
  if (typeof confirmation !== "string" || confirmation.trim() !== ctx.organizationName) {
    throw validationFailed("Type the organization name exactly to confirm");
  }
  await withTenant(ctx.organizationId, async (tx) => {
    const billing = await tx.billingAccount.findUnique({ where: { organizationId: ctx.organizationId } });
    if (billing?.subscriptionId && billing.status && PAID_STATUSES.has(billing.status)) {
      throw conflict("Cancel the paid plan in Billing → Manage billing before deleting the organization");
    }
    await tx.organization.delete({ where: { id: ctx.organizationId } });
  });
  log.warn({ organizationId: ctx.organizationId, userId: ctx.userId }, "organization deleted");
}
