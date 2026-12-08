import { FixtureAdapter, setAnswerEngineOverride } from "@acknowleg/answer-engines";
import { withApiKeyHash } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { authenticateApiKey, createApiKey, hashApiKey, listApiKeys, revokeApiKey } from "@acknowleg/domain/api-keys";
import { createBrand } from "@acknowleg/domain/brands";
import { handleMcpMessage } from "@acknowleg/domain/mcp";
import { createPrompt, listPrompts } from "@acknowleg/domain/prompts";
import { getVisibilityOverview, requestPromptRuns } from "@acknowleg/domain/visibility";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

let a: TenantFixture;
let b: TenantFixture;
let admin: TenantContext;
let member: TenantContext;
let brandA: string;
let brandB: string;

const READ = ["brand:read", "visibility:read"];

beforeEach(async () => {
  await resetDatabase();
  setAnswerEngineOverride([new FixtureAdapter()]);
  a = await createTenant("Org A");
  b = await createTenant("Org B");
  const ad = await seedUser("Admin");
  await seedMembership(a.organizationId, ad.id, "admin");
  admin = await resolveTenantById(ad.id, a.organizationId);
  const m = await seedUser("Member");
  await seedMembership(a.organizationId, m.id, "member");
  member = await resolveTenantById(m.id, a.organizationId);
  brandA = (await createBrand(a.ctx, { name: "Acme", domain: "acme.com" })).id;
  brandB = (await createBrand(b.ctx, { name: "Beta", domain: "beta.io" })).id;
  await createPrompt(a.ctx, brandA, { text: "Best analytics tools for startups" });
});
afterEach(() => setAnswerEngineOverride(undefined));

describe("API keys (Phase 14)", () => {
  it("act as their creator, limited to their scopes, and never store the key", async () => {
    await expect(createApiKey(member, { name: "Mine", scopes: READ })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createApiKey(admin, { name: "Bad", scopes: ["member:manage"] })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    const created = await createApiKey(admin, { name: "Dashboard", scopes: READ });
    expect(created.key).toMatch(/^agp_live_[A-Za-z0-9]{40}$/);
    const ctx = await authenticateApiKey(created.key);
    expect(ctx).toMatchObject({ organizationId: a.organizationId, userId: admin.userId, role: "admin" });

    // Read scopes work through the same services as the app.
    expect(await listPrompts(ctx, brandA)).toHaveLength(1);
    expect((await getVisibilityOverview(ctx, brandA)).windowDays).toBe(30);
    // The admin role could do these; the key's scopes cannot.
    await expect(createPrompt(ctx, brandA, { text: "Another question here" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(requestPromptRuns(ctx, recordingQueue(), brandA)).rejects.toMatchObject({ code: "FORBIDDEN" });

    const rows = await getOwnerDb().apiKey.findMany();
    expect(JSON.stringify(rows)).not.toContain(created.key);
    expect(rows[0]!.keyHash).toBe(hashApiKey(created.key));
    expect(rows[0]!.lastUsedAt).not.toBeNull();
    expect(JSON.stringify(await getOwnerDb().auditLog.findMany())).not.toContain(created.key);
  });

  it("cannot reach another organization's data", async () => {
    const { key } = await createApiKey(admin, { name: "A key", scopes: [...READ, "prompt:write"] });
    const ctx = await authenticateApiKey(key);
    await expect(getVisibilityOverview(ctx, brandB)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(createPrompt(ctx, brandB, { text: "Planted in another org" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await getOwnerDb().prompt.count({ where: { brandId: brandB } })).toBe(0);
    // The key-hash context exposes that one key row and nothing else.
    await withApiKeyHash(hashApiKey(key), async (tx) => {
      expect(await tx.apiKey.count()).toBe(1);
      expect(await tx.brand.count()).toBe(0);
      expect(await tx.prompt.count()).toBe(0);
    });
    expect(await listApiKeys(b.ctx)).toEqual([]);
  });

  it("stop working when revoked, expired, malformed, or when the creator leaves", async () => {
    const revoked = await createApiKey(admin, { name: "Revoked", scopes: READ });
    await revokeApiKey(admin, revoked.id);
    await expect(authenticateApiKey(revoked.key)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });

    const expiring = await createApiKey(admin, { name: "Expiring", scopes: READ, expiresInDays: 1 });
    await expect(authenticateApiKey(expiring.key, new Date(Date.now() + 2 * 86_400_000))).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    await expect(authenticateApiKey("agp_live_notarealkey")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await expect(authenticateApiKey(`agp_live_${"x".repeat(40)}`)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });

    const orphan = await createApiKey(admin, { name: "Orphan", scopes: READ });
    await getOwnerDb().membership.deleteMany({ where: { userId: admin.userId, organizationId: a.organizationId } });
    await expect(authenticateApiKey(orphan.key)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });
});

describe("MCP server (Phase 14)", () => {
  const call = (ctx: TenantContext, id: number, method: string, params?: object) =>
    handleMcpMessage(ctx, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) }, { queue: recordingQueue() });

  it("speaks MCP and runs tools through the domain services with the key's scopes", async () => {
    const ctx = await authenticateApiKey((await createApiKey(admin, { name: "MCP", scopes: READ })).key);
    expect(
      await call(ctx, 1, "initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "t", version: "1" },
      }),
    ).toMatchObject({
      result: {
        protocolVersion: "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "acknowleg" },
      },
    });
    expect(
      await handleMcpMessage(ctx, { jsonrpc: "2.0", method: "notifications/initialized" }, { queue: recordingQueue() }),
    ).toBeNull();
    const list = (await call(ctx, 2, "tools/list")) as {
      result: { tools: { name: string; inputSchema: { type: string } }[] };
    };
    expect(list.result.tools.map((t) => t.name)).toEqual([
      "list_brands",
      "get_visibility",
      "list_prompts",
      "add_prompt",
      "run_monitoring",
      "get_shopping",
      "get_revenue",
    ]);
    expect(list.result.tools.every((t) => t.inputSchema.type === "object")).toBe(true);

    const brands = (await call(ctx, 3, "tools/call", { name: "list_brands", arguments: {} })) as {
      result: { structuredContent: { items: { id: string }[] } };
    };
    expect(brands.result.structuredContent.items.map((x) => x.id)).toEqual([brandA]);
    expect(
      await call(ctx, 4, "tools/call", { name: "get_visibility", arguments: { brandId: brandA, days: 7 } }),
    ).toMatchObject({
      result: { structuredContent: { windowDays: 7 } },
    });
    // Scope and tenancy failures are tool errors, not crashes; nothing is written.
    expect(
      await call(ctx, 5, "tools/call", {
        name: "add_prompt",
        arguments: { brandId: brandA, text: "A question via MCP" },
      }),
    ).toMatchObject({
      result: { isError: true, content: [{ text: expect.stringContaining("FORBIDDEN") as string }] },
    });
    expect(await call(ctx, 6, "tools/call", { name: "get_visibility", arguments: { brandId: brandB } })).toMatchObject({
      result: { isError: true, content: [{ text: expect.stringContaining("NOT_FOUND") as string }] },
    });
    expect(
      await call(ctx, 7, "tools/call", { name: "get_visibility", arguments: { brandId: brandA, days: 12 } }),
    ).toMatchObject({
      result: { isError: true },
    });
    expect(await call(ctx, 8, "tools/call", { name: "drop_tables", arguments: {} })).toMatchObject({
      error: { code: -32602 },
    });
    expect(await call(ctx, 9, "resources/list")).toMatchObject({ error: { code: -32601 } });
    expect(await getOwnerDb().prompt.count()).toBe(1);
  });

  it("writes when the key allows it", async () => {
    const ctx = await authenticateApiKey(
      (await createApiKey(admin, { name: "Writer", scopes: [...READ, "prompt:write", "visibility:run"] })).key,
    );
    expect(
      await call(ctx, 1, "tools/call", {
        name: "add_prompt",
        arguments: { brandId: brandA, text: "Which CRM integrates with Acme?" },
      }),
    ).toMatchObject({
      result: { structuredContent: { text: "Which CRM integrates with Acme?" } },
    });
    expect(await call(ctx, 2, "tools/call", { name: "run_monitoring", arguments: { brandId: brandA } })).toMatchObject({
      result: { structuredContent: { queued: 2 } },
    });
  });
});
