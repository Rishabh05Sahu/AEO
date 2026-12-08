import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

// Needs the workers process (fixture writer); publishing also needs the local WordPress test site.
test.skip(!process.env.E2E_EXTERNAL || !process.env.E2E_FIXTURE_ENGINE, "needs workers with fixture models");

test("brief → AI draft → edit → approval → publish to WordPress", async ({ page }) => {
  await signUp(page, "Content Tester", uniqueEmail("content"));
  const slug = await createOrganization(page, `Content Org ${Date.now()}`);
  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill("acme-content.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Acme" })).toBeVisible();

  await page.getByRole("link", { name: "Facts", exact: true }).click();
  await page.getByLabel("Claim", { exact: true }).fill("Acme Pro costs $49 per month.");
  await page.getByRole("button", { name: "Add claim" }).click();
  await expect(page.getByText("Claim added")).toBeVisible();

  await page.getByRole("link", { name: "Content", exact: true }).click();
  await page.getByLabel("Title").fill("Acme pricing FAQ");
  await page.getByLabel("Type").selectOption("faq");
  await page.getByLabel("Other questions to answer (one per line)").fill("How much does Acme cost?");
  await page.getByRole("button", { name: "Create brief" }).click();
  await expect(page.getByRole("link", { name: "Back to content" })).toBeVisible();
  await expect(page.getByText("answers: How much does Acme cost?")).toBeVisible();

  await page.getByRole("button", { name: "Write AI draft" }).click();
  await expect(page.getByText("Draft · v1")).toBeVisible({ timeout: 45_000 });
  await expect(page.getByRole("list", { name: "Optimization checks" })).toBeVisible();
  const editor = page.getByLabel("Draft (Markdown)");
  await expect(editor).toHaveValue(/Acme states: Acme Pro costs \$49 per month\./);

  await editor.fill(`${await editor.inputValue()}\nTeams save 40% with Acme.\n`);
  await page.getByRole("button", { name: "Save version" }).click();
  await expect(page.getByText("Saved as version 2")).toBeVisible();
  await expect(page.getByLabel("Unsupported numbers")).toContainText("Teams save 40% with Acme.");

  await page.getByRole("button", { name: "Request review of v2" }).click();
  await expect(page.getByText("v2 requested by Content Tester.")).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Connect a WordPress site on the Content page first.")).toBeVisible();

  const wpPassword = process.env.E2E_WORDPRESS_PASSWORD;
  test.skip(!wpPassword, "set E2E_WORDPRESS_URL/USER/PASSWORD (pnpm cms:up) to test publishing");
  await page.getByRole("link", { name: "Back to content" }).click();
  await page.getByLabel("Site URL").fill(process.env.E2E_WORDPRESS_URL ?? "http://localhost:8088");
  await page.getByLabel("Username").fill(process.env.E2E_WORDPRESS_USER ?? "agp-admin");
  await page.getByLabel("Application password").fill(wpPassword!);
  await page.getByRole("button", { name: "Connect site" }).click();
  const sites = page.getByRole("list", { name: "Publishing destinations" });
  await expect(sites.getByText("ok", { exact: true })).toBeVisible({ timeout: 45_000 });

  await page.getByRole("link", { name: "Acme pricing FAQ" }).click();
  await page.getByRole("button", { name: "Publish v2" }).click();
  const publications = page.getByRole("list", { name: "Publications" });
  await expect(publications.getByRole("link", { name: "View on site (draft)" })).toBeVisible({ timeout: 45_000 });
  await expect(publications).toContainText("post created");
});
