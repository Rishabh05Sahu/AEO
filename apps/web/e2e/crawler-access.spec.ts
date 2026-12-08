import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

// Needs the workers process running and outbound internet access, so it is opt-in.
test.skip(!process.env.E2E_EXTERNAL, "set E2E_EXTERNAL=1 with workers running to enable");

test("runs a robots.txt AI crawler access check through the worker", async ({ page }) => {
  await signUp(page, "Crawler Tester", uniqueEmail("crawler"));
  const slug = await createOrganization(page, `Crawler Org ${Date.now()}`);

  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Anthropic");
  await page.getByLabel("Primary domain").fill("anthropic.com");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Anthropic" })).toBeVisible();

  await page.getByRole("link", { name: "Website", exact: true }).click();
  await page.getByRole("button", { name: "Run check" }).click();
  await expect(page.getByRole("cell", { name: "GPTBot", exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText(/HTTP \d{3}/)).toBeVisible();
});

test("builds a page inventory from a real sitemap through the worker", async ({ page }) => {
  await signUp(page, "Inventory Tester", uniqueEmail("inventory"));
  const slug = await createOrganization(page, `Inventory Org ${Date.now()}`);

  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Anthropic");
  await page.getByLabel("Primary domain").fill("anthropic.com");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Anthropic" })).toBeVisible();

  await page.getByRole("link", { name: "Website", exact: true }).click();
  await page.getByRole("button", { name: "Build inventory" }).click();
  await expect(page.getByText(/\d+ pages from \d+ sitemap files/)).toBeVisible({ timeout: 60_000 });

  await expect(page.getByText("Content gaps", { exact: true })).toBeVisible();
  await expect(page.getByText(/No answers collected yet: run monitoring/)).toBeVisible();

  const filters = page.getByRole("navigation", { name: "Filter pages by type" });
  await filters.getByRole("link", { name: /^Legal \d+$/ }).click();
  await expect(page).toHaveURL(/\?type=legal/);
  const rows = page.getByRole("row").filter({ hasText: "Legal" });
  await expect(rows.first()).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Blog & articles" })).toHaveCount(0);

  await page.getByLabel("Automatic refresh").selectOption("weekly");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Inventory refresh scheduled weekly")).toBeVisible();
  await expect(page.getByText(/Next refresh:/)).toBeVisible();

  // Leave no live schedule behind in the shared development database.
  await page.getByLabel("Automatic refresh").selectOption("off");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Automatic refresh turned off")).toBeVisible();
});

test("watches a real competitor pricing page through the worker", async ({ page }) => {
  await signUp(page, "Watch Tester", uniqueEmail("watch"));
  const slug = await createOrganization(page, `Watch Org ${Date.now()}`);

  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Mixpanel");
  await page.getByLabel("Primary domain").fill("mixpanel.com");
  await page.getByRole("button", { name: "Create brand" }).click();
  await page.getByRole("link", { name: "Competitors", exact: true }).click();
  await page.getByLabel("Competitor name").fill("PostHog");
  await page.getByLabel("Domain (optional)").fill("posthog.com");
  await page.getByRole("button", { name: "Add competitor" }).click();
  await expect(page.getByRole("cell", { name: "PostHog", exact: true })).toBeVisible();

  await page.getByLabel("Page URL").fill("https://posthog.com/pricing");
  await page.getByRole("button", { name: "Watch page" }).click();
  const pages = page.getByRole("table", { name: "Watched pages" });
  await expect(pages.getByText("First snapshot saved")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("No changes detected yet.")).toBeVisible();
  // Pricing pages are also read for plans (synthetic extractor with ANSWER_ENGINE_FIXTURES=1).
  await expect(page.getByRole("region", { name: "PostHog pricing" })).toBeVisible();

  // A features page is read for features and integrations (synthetic extractor in fixture mode).
  await page.getByLabel("Page URL").fill("https://posthog.com/product-analytics");
  await page.getByLabel("Page type").selectOption("features");
  await page.getByRole("button", { name: "Watch page" }).click();
  await expect(page.getByRole("region", { name: "PostHog features" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Compare features" }).click();
  await expect(page.getByText("No capability is listed by two or more competitors yet.")).toBeVisible({
    timeout: 45_000,
  });

  // Leave nothing scheduled in the shared development database.
  for (const pause of await pages.getByRole("button", { name: "Pause" }).all()) await pause.click();
  await expect(pages.getByText("Paused", { exact: true })).toHaveCount(2);
});

test("reads an uploaded access log and verifies crawlers against published IP ranges", async ({ page }) => {
  await signUp(page, "Log Tester", uniqueEmail("logs"));
  const slug = await createOrganization(page, `Log Org ${Date.now()}`);
  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill("acme-logs.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await page.getByRole("link", { name: "Website", exact: true }).click();

  // 132.196.86.0/24 is in OpenAI's published GPTBot ranges; 203.0.113.0/24 is a documentation range.
  const log = [
    '132.196.86.10 - - [01/Dec/2026:01:00:00 +0000] "GET /pricing HTTP/1.1" 200 512 "-" "Mozilla/5.0 (compatible; GPTBot/1.2)"',
    '203.0.113.5 - - [01/Dec/2026:02:00:00 +0000] "GET /pricing HTTP/1.1" 200 512 "-" "Mozilla/5.0 (compatible; GPTBot/1.2)"',
    '192.0.2.10 - - [01/Dec/2026:03:00:00 +0000] "GET /docs HTTP/1.1" 200 512 "https://chatgpt.com/" "Mozilla/5.0 Chrome/130"',
  ].join("\n");
  await page
    .getByLabel("Access log file")
    .setInputFiles({ name: "access.log", mimeType: "text/plain", buffer: Buffer.from(log) });
  await page.getByRole("button", { name: "Upload log" }).click();
  await expect(page.getByText(/3 of 3 lines read · 2 AI crawler requests · 1 AI-referred visits/)).toBeVisible({
    timeout: 60_000,
  });
  const crawlers = page.getByRole("table", { name: "AI crawlers" });
  await expect(crawlers.getByText("1 verified · 1 from other IPs (likely spoofed)")).toBeVisible();
  await expect(page.getByText("ChatGPT 1")).toBeVisible();
});
