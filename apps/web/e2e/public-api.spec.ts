import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

test("creates a scoped API key and uses it for REST and MCP", async ({ page, request }) => {
  await signUp(page, "API Tester", uniqueEmail("api"));
  const slug = await createOrganization(page, `API Org ${Date.now()}`);
  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill("acme-api.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Acme" })).toBeVisible();
  const brandId = /brands\/([0-9a-f-]{36})/.exec(page.url())![1]!;

  await page.getByRole("link", { name: "Workspace settings" }).click();
  await page.getByRole("link", { name: "API keys" }).click();
  await expect(page.getByRole("heading", { name: "API keys", level: 1 })).toBeVisible();
  await page.getByLabel("Name").fill("E2E read key");
  await page.getByRole("button", { name: "Create key" }).click();
  const key = (await page.getByLabel("New API key").textContent())!.trim();
  expect(key).toMatch(/^agp_live_/);
  const orgId = /\/api\/v1\/orgs\/([0-9a-f-]{36})/.exec((await page.locator("main").textContent()) ?? "")![1]!;
  await expect(page.getByRole("table", { name: "API keys" })).toContainText("E2E read key");

  const auth = { authorization: `Bearer ${key}` };
  const base = `/api/v1/orgs/${orgId}/brands/${brandId}`;
  const visibility = await request.get(`${base}/visibility?days=7`, { headers: auth });
  expect(visibility.status()).toBe(200);
  expect(((await visibility.json()) as { data: { windowDays: number } }).data.windowDays).toBe(7);
  expect(visibility.headers()["ratelimit-limit"]).toBe("120");

  // Default read scopes: writing a prompt is refused; other orgs look like they do not exist.
  const write = await request.post(`${base}/prompts`, { headers: auth, data: { text: "Best tools for growth teams" } });
  expect(write.status()).toBe(403);
  expect(
    (await request.get(`/api/v1/orgs/00000000-0000-7000-8000-000000000000/brands`, { headers: auth })).status(),
  ).toBe(404);
  expect(
    (await request.get(`${base}/visibility`, { headers: { authorization: "Bearer agp_live_bogus" } })).status(),
  ).toBe(401);
  expect((await request.get(`${base}/visibility?days=12`, { headers: auth })).status()).toBe(422);

  const spec = await request.get("/api/v1/openapi.json");
  expect(((await spec.json()) as { paths: object }).paths).toHaveProperty([
    "/api/v1/orgs/{orgId}/brands/{brandId}/visibility",
  ]);

  const mcp = await request.post("/api/mcp", { headers: auth, data: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
  expect(mcp.status()).toBe(200);
  const tools = ((await mcp.json()) as { result: { tools: { name: string }[] } }).result.tools;
  expect(tools.map((t) => t.name)).toContain("get_visibility");
  expect((await request.post("/api/mcp", { data: { jsonrpc: "2.0", id: 1, method: "tools/list" } })).status()).toBe(
    401,
  );
  expect(
    (
      await request.post("/api/mcp", {
        headers: { ...auth, origin: "https://evil.example" },
        data: { jsonrpc: "2.0", id: 1, method: "ping" },
      })
    ).status(),
  ).toBe(403);

  // A write key: the same Idempotency-Key replays the first response instead of adding twice.
  await page.getByLabel("Name").fill("E2E write key");
  await page.getByRole("checkbox", { name: /prompt:write/ }).check();
  await page.getByRole("button", { name: "Create key" }).click();
  await expect(page.getByLabel("New API key")).not.toHaveText(key);
  const writeKey = (await page.getByLabel("New API key").textContent())!.trim();
  const post = () =>
    request.post(`${base}/prompts`, {
      headers: { authorization: `Bearer ${writeKey}`, "idempotency-key": "e2e-prompt-1" },
      data: { text: "Best tools for growth teams" },
    });
  const first = await post();
  expect(first.status()).toBe(201);
  const second = await post();
  expect(second.status()).toBe(201);
  expect(second.headers()["idempotent-replayed"]).toBe("true");
  const listed = await request.get(`${base}/prompts`, { headers: auth });
  expect(((await listed.json()) as { data: unknown[] }).data).toHaveLength(1);

  await page
    .getByRole("row", { name: /E2E read key/ })
    .getByRole("button", { name: "Revoke" })
    .click();
  await expect(page.getByRole("row", { name: /E2E read key/ })).toContainText("revoked");
  expect((await request.get(`${base}/visibility`, { headers: auth })).status()).toBe(401);
});
