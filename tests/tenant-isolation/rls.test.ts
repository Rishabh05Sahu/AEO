/**
 * Database-level isolation: these tests bypass the domain layer and talk to PostgreSQL as the
 * runtime role, proving RLS holds even if application code forgets a filter.
 */
import { getDb, withTenant, withUser } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedBrand } from "@acknowleg/db/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

let a: TenantFixture;
let b: TenantFixture;
let brandB: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await createTenant("Org A");
  b = await createTenant("Org B");
  await seedBrand(a.organizationId, "a-brand.com");
  brandB = await seedBrand(b.organizationId, "b-brand.com");
});

describe("without a tenant context", () => {
  it("returns no tenant rows at all (fail closed)", async () => {
    const db = getDb();
    expect(await db.brand.count()).toBe(0);
    expect(await db.organization.count()).toBe(0);
    expect(await db.membership.count()).toBe(0);
    expect(await db.auditLog.count()).toBe(0);
  });
});

describe("withTenant", () => {
  it("only reads the current organization's rows, even with no filter", async () => {
    const brands = await withTenant(a.organizationId, (tx) => tx.brand.findMany());
    expect(brands.map((brand) => brand.domain)).toEqual(["a-brand.com"]);

    const orgs = await withTenant(a.organizationId, (tx) => tx.organization.findMany());
    expect(orgs.map((org) => org.id)).toEqual([a.organizationId]);
  });

  it("cannot update or delete another organization's rows", async () => {
    const updated = await withTenant(a.organizationId, (tx) =>
      tx.brand.updateMany({ where: { id: brandB.id }, data: { name: "hijacked" } }),
    );
    const deleted = await withTenant(a.organizationId, (tx) => tx.brand.deleteMany({ where: { id: brandB.id } }));
    expect(updated.count).toBe(0);
    expect(deleted.count).toBe(0);

    const untouched = await getOwnerDb().brand.findUniqueOrThrow({ where: { id: brandB.id } });
    expect(untouched.name).toBe("b-brand.com");
  });

  it("rejects inserts that claim another organization", async () => {
    await expect(
      withTenant(a.organizationId, (tx) =>
        tx.brand.create({ data: { organizationId: b.organizationId, name: "x", domain: "x.com" } }),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("cannot move a row into another organization", async () => {
    const [own] = await withTenant(a.organizationId, (tx) => tx.brand.findMany());
    await expect(
      withTenant(a.organizationId, (tx) =>
        tx.brand.update({ where: { id: own!.id }, data: { organizationId: b.organizationId } }),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("does not leak the context to later queries on pooled connections", async () => {
    for (let i = 0; i < 25; i++) {
      await withTenant(a.organizationId, (tx) => tx.brand.count());
      const [row] = await getDb().$queryRaw<{ org: string | null }[]>`
        SELECT nullif(current_setting('app.org_id', true), '') AS org`;
      expect(row?.org ?? null).toBeNull();
    }
    expect(await getDb().brand.count()).toBe(0);
  });

  it("rejects malformed organization identifiers", async () => {
    await expect(withTenant("not-a-uuid", (tx) => tx.brand.count())).rejects.toThrow(/Invalid identifier/);
  });
});

describe("withUser", () => {
  it("lists only the user's own memberships and organizations", async () => {
    const memberships = await withUser(a.userId, (tx) => tx.membership.findMany());
    expect(memberships.map((m) => m.organizationId)).toEqual([a.organizationId]);

    const orgs = await withUser(a.userId, (tx) => tx.organization.findMany());
    expect(orgs.map((org) => org.id)).toEqual([a.organizationId]);
  });

  it("does not expose tenant data such as brands", async () => {
    expect(await withUser(a.userId, (tx) => tx.brand.count())).toBe(0);
  });

  it("cannot add the user to another organization", async () => {
    await expect(
      withUser(a.userId, (tx) =>
        tx.membership.create({ data: { organizationId: b.organizationId, userId: a.userId, role: "owner" } }),
      ),
    ).rejects.toThrow(/row-level security/i);
  });
});

describe("audit logs", () => {
  it("are append-only for the runtime role", async () => {
    await withTenant(a.organizationId, (tx) =>
      tx.auditLog.create({ data: { organizationId: a.organizationId, action: "test", targetType: "test" } }),
    );
    await expect(
      withTenant(a.organizationId, (tx) => tx.auditLog.updateMany({ data: { action: "tampered" } })),
    ).rejects.toThrow(/permission denied/i);
    await expect(withTenant(a.organizationId, (tx) => tx.auditLog.deleteMany())).rejects.toThrow(/permission denied/i);
  });
});
