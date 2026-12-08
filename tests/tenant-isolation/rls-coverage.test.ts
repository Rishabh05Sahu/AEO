/**
 * Guard for new tables: every table carrying organization_id must have row-level security enabled
 * and forced, with at least one policy, so a forgotten migration step fails CI instead of leaking.
 */
import { getOwnerDb } from "@acknowleg/db/testing";
import { describe, expect, it } from "vitest";

describe("RLS coverage", () => {
  it("enables and forces RLS on every tenant table", async () => {
    const tables = await getOwnerDb().$queryRaw<
      { table: string; enabled: boolean; forced: boolean; policies: number }[]
    >`
      SELECT c.relname AS table, c.relrowsecurity AS enabled, c.relforcerowsecurity AS forced,
             (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS policies
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      WHERE c.relkind = 'r'
        AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'organization_id' AND NOT a.attisdropped)
      ORDER BY c.relname`;
    expect(tables.length).toBeGreaterThan(40);
    const unprotected = tables.filter((t) => !t.enabled || !t.forced || t.policies === 0).map((t) => t.table);
    expect(unprotected).toEqual([]);
  });
});
