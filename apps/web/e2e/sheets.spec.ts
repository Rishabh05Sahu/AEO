import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

// Needs the workers process with fixture models (the synthetic writer fails rows containing FAIL_ROW).
test.skip(!process.env.E2E_EXTERNAL || !process.env.E2E_FIXTURE_ENGINE, "needs workers with fixture models");

test("fills an AI column per row with status, filters and exports", async ({ page }) => {
  await signUp(page, "Sheet Tester", uniqueEmail("sheets"));
  const slug = await createOrganization(page, `Sheets Org ${Date.now()}`);
  await page.goto(`/o/${slug}/skills`);
  await page.getByRole("list", { name: "Skill library" }).getByRole("button", { name: "Add" }).first().click();
  await expect(page.getByText("Added to your skills")).toBeVisible();

  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill("acme-sheets.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Acme" })).toBeVisible();

  await page.getByRole("link", { name: "Sheets", exact: true }).click();
  await page.getByLabel("Name").fill("Topic research");
  await page.getByLabel("Template").selectOption({ label: "Prompt research" });
  await page.getByRole("button", { name: "Create sheet" }).click();
  await page.getByLabel(/Paste rows/).fill("Topic\nproduct analytics\nsession replay\nbroken FAIL_ROW");
  await page.getByRole("button", { name: "Add rows" }).click();
  await expect(page.getByText("Added 3 rows")).toBeVisible();

  await expect(page.getByText(/Uses 3 AI calls/)).toBeVisible();
  await page.getByRole("button", { name: "Compute 3 rows" }).click();
  const panel = page.getByLabel("AI column Buyer questions");
  await expect(panel).toContainText("2 done · 1 failed", { timeout: 45_000 });
  const rows = page.getByRole("table", { name: "Rows" });
  await expect(rows).toContainText("fixture: product analytics");
  await expect(panel.getByRole("button", { name: "Compute 1 rows" })).toBeVisible();

  await page.getByLabel("Status").selectOption({ label: "Buyer questions: failed" });
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page.getByText("1 matching rows")).toBeVisible();
  const href = await page.getByRole("link", { name: "Export CSV" }).getAttribute("href");
  const csv = await (await page.request.get(href!)).text();
  expect(csv.trim().split(/\r\n/)).toEqual([
    "topic,buyer_questions,buyer_questions__status",
    "broken FAIL_ROW,,failed",
  ]);
});
