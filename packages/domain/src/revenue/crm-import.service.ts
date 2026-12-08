import { conflict, validationFailed } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseContacts, parseDeals } from "./crm-parser";
import { upsertContacts, upsertDeals } from "./crm-writer";
import { identityHash } from "./identity";
import { attributeJob, MAX_CRM_ROWS } from "./revenue.schema";

async function begin(
  tx: Tx,
  ctx: TenantContext,
  brandId: string,
  kind: "contacts" | "deals",
  filename: string,
  rows: number,
) {
  await requireBrand(tx, ctx, brandId);
  const site = await tx.trackingSite.findFirst({ where: { brandId }, select: { identitySalt: true } });
  if (!site) throw conflict("Set up tracking first: CRM emails are matched to visits through the site's identity key");
  const record = await tx.crmImport.create({
    data: {
      organizationId: ctx.organizationId,
      brandId,
      kind,
      filename: filename.slice(0, 200) || `${kind}.csv`,
      rows,
      createdById: ctx.userId,
    },
  });
  return { salt: site.identitySalt, importId: record.id };
}

function check<T>(parsed: { rows: T[]; problems: string[] }) {
  if (parsed.rows.length === 0)
    throw validationFailed(parsed.problems[0] ?? "The file has no rows", { problems: parsed.problems });
  if (parsed.rows.length > MAX_CRM_ROWS) throw validationFailed(`At most ${MAX_CRM_ROWS} rows per import`);
}

async function recompute(ctx: TenantContext, queue: JobQueue, brandId: string, importId: string) {
  await enqueueJob(
    queue,
    attributeJob,
    { brandId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${brandId}:import:${importId}` },
  );
}

/** REV-05: imports a contacts (leads) export. Emails are hashed on arrival and never stored. */
export async function importContacts(
  ctx: TenantContext,
  queue: JobQueue,
  brandId: string,
  input: { filename: string; text: string },
) {
  assertPermission(ctx, "revenue:manage");
  const parsed = parseContacts(input.text);
  check(parsed);
  const result = await withTenant(ctx.organizationId, async (tx) => {
    const { salt, importId } = await begin(tx, ctx, brandId, "contacts", input.filename, parsed.rows.length);
    const rows = parsed.rows.map((r) => ({
      hash: identityHash(salt, r.email)!,
      createdAt: r.createdAt,
      stage: r.stage,
      selfReported: r.selfReported,
    }));
    const contacts = await upsertContacts(tx, { organizationId: ctx.organizationId, brandId, importId }, rows);
    await recordAudit(tx, ctx, {
      action: "revenue.contacts_imported",
      targetType: "crm_import",
      targetId: importId,
      metadata: { rows: rows.length },
    });
    return { importId, contacts };
  });
  await recompute(ctx, queue, brandId, result.importId);
  return { ...result, problems: parsed.problems };
}

/**
 * REV-06: imports a deals export. A deal whose contact was not imported creates a minimal lead
 * dated at the deal's creation. Amounts keep their own currency (the default fills a missing column).
 */
export async function importDeals(
  ctx: TenantContext,
  queue: JobQueue,
  brandId: string,
  input: { filename: string; text: string; defaultCurrency: string },
) {
  assertPermission(ctx, "revenue:manage");
  const currency = input.defaultCurrency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw validationFailed("Default currency must be a 3-letter code such as USD");
  const parsed = parseDeals(input.text);
  check(parsed);
  const result = await withTenant(ctx.organizationId, async (tx) => {
    const { salt, importId } = await begin(tx, ctx, brandId, "deals", input.filename, parsed.rows.length);
    const scope = { organizationId: ctx.organizationId, brandId, importId };
    const deals = await upsertDeals(
      tx,
      scope,
      parsed.rows.map((r) => ({ ...r, hash: identityHash(salt, r.email)!, currency: r.currency ?? currency })),
    );
    await recordAudit(tx, ctx, {
      action: "revenue.deals_imported",
      targetType: "crm_import",
      targetId: importId,
      metadata: { rows: deals },
    });
    return { importId, deals };
  });
  await recompute(ctx, queue, brandId, result.importId);
  return { ...result, problems: parsed.problems };
}

/** Recomputes attribution on demand (e.g. after changing the lookback window). */
export async function requestAttribution(ctx: TenantContext, queue: JobQueue, brandId: string) {
  assertPermission(ctx, "revenue:manage");
  await withTenant(ctx.organizationId, (tx) => requireBrand(tx, ctx, brandId));
  const bucket = Math.floor(Date.now() / 60_000);
  await enqueueJob(
    queue,
    attributeJob,
    { brandId },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: `${brandId}:manual:${bucket}` },
  );
}
