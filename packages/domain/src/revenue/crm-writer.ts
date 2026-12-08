import { randomUUID } from "node:crypto";
import { Prisma, type Tx } from "@acknowleg/db";

/** Bulk writers shared by CSV imports and live CRM syncs (SQL unnest; per-row upserts are too slow). */
const CHUNK = 5000;
export const chunks = <T>(items: T[]) =>
  Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) => items.slice(i * CHUNK, (i + 1) * CHUNK));

export interface WriteScope {
  organizationId: string;
  brandId: string;
  importId: string;
}

export interface ContactWrite {
  hash: string;
  createdAt: Date;
  stage: string;
  selfReported: string | null;
}

export interface DealWrite {
  hash: string;
  externalId: string;
  name: string;
  status: "open" | "won" | "lost";
  amount: string;
  currency: string;
  createdAt: Date;
  closedAt: Date | null;
}

/**
 * Inserts or updates contacts by hashed email. A later export restates stage and source; the
 * earliest creation date is kept. With `onlyMissing`, existing contacts are left untouched.
 */
export async function upsertContacts(tx: Tx, scope: WriteScope, rows: ContactWrite[], onlyMissing = false) {
  const unique = new Map<string, ContactWrite>();
  for (const r of rows) {
    const prev = unique.get(r.hash);
    unique.set(r.hash, prev ? { ...r, createdAt: prev.createdAt < r.createdAt ? prev.createdAt : r.createdAt } : r);
  }
  for (const part of chunks([...unique.values()])) {
    const insert = Prisma.sql`
      INSERT INTO revenue_contacts (id, organization_id, brand_id, identity_hash, created_at_source, stage, self_reported, import_id)
      SELECT u.id, ${scope.organizationId}::uuid, ${scope.brandId}::uuid, u.h, u.c::timestamp, u.s, u.r, ${scope.importId}::uuid
      FROM unnest(${part.map(() => randomUUID())}::uuid[], ${part.map((r) => r.hash)}::text[],
                  ${part.map((r) => r.createdAt.toISOString())}::text[], ${part.map((r) => r.stage)}::text[],
                  ${part.map((r) => r.selfReported)}::text[]) AS u(id, h, c, s, r)`;
    await tx.$executeRaw(
      onlyMissing
        ? Prisma.sql`${insert} ON CONFLICT (brand_id, identity_hash) DO NOTHING`
        : Prisma.sql`${insert}
          ON CONFLICT (brand_id, identity_hash) DO UPDATE SET
            created_at_source = LEAST(revenue_contacts.created_at_source, EXCLUDED.created_at_source),
            stage = EXCLUDED.stage,
            self_reported = COALESCE(EXCLUDED.self_reported, revenue_contacts.self_reported),
            import_id = EXCLUDED.import_id`,
    );
  }
  return unique.size;
}

/** Upserts deals by external id; a deal whose contact is unknown creates a minimal lead dated at the deal. */
export async function upsertDeals(tx: Tx, scope: WriteScope, deals: DealWrite[]) {
  await upsertContacts(
    tx,
    scope,
    deals.map((d) => ({ hash: d.hash, createdAt: d.createdAt, stage: "lead", selfReported: null })),
    true,
  );
  const contactIds = new Map<string, string>();
  for (const part of chunks([...new Set(deals.map((d) => d.hash))])) {
    const found = await tx.revenueContact.findMany({
      where: { brandId: scope.brandId, identityHash: { in: part } },
      select: { id: true, identityHash: true },
    });
    for (const c of found) contactIds.set(c.identityHash, c.id);
  }
  const unique = [...new Map(deals.map((d) => [d.externalId, d])).values()];
  for (const part of chunks(unique)) {
    await tx.$executeRaw`
      INSERT INTO revenue_deals (id, organization_id, brand_id, contact_id, external_id, name, status, amount, currency, created_at_source, closed_at, import_id)
      SELECT u.id, ${scope.organizationId}::uuid, ${scope.brandId}::uuid, u.contact, u.ext, u.name, u.status, u.amount::numeric, u.cur, u.created::timestamp, u.closed::timestamp, ${scope.importId}::uuid
      FROM unnest(
        ${part.map(() => randomUUID())}::uuid[], ${part.map((d) => contactIds.get(d.hash)!)}::uuid[], ${part.map((d) => d.externalId)}::text[],
        ${part.map((d) => d.name)}::text[], ${part.map((d) => d.status)}::text[], ${part.map((d) => d.amount)}::text[],
        ${part.map((d) => d.currency)}::text[], ${part.map((d) => d.createdAt.toISOString())}::text[],
        ${part.map((d) => d.closedAt?.toISOString() ?? null)}::text[]
      ) AS u(id, contact, ext, name, status, amount, cur, created, closed)
      ON CONFLICT (brand_id, external_id) DO UPDATE SET
        contact_id = EXCLUDED.contact_id, name = EXCLUDED.name, status = EXCLUDED.status, amount = EXCLUDED.amount,
        currency = EXCLUDED.currency, created_at_source = EXCLUDED.created_at_source, closed_at = EXCLUDED.closed_at,
        import_id = EXCLUDED.import_id`;
  }
  return unique.length;
}
