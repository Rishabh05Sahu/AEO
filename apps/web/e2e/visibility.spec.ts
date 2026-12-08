import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

// Needs web + workers started with ANSWER_ENGINE_FIXTURES=1 (synthetic engine, no provider cost).
test.skip(!process.env.E2E_FIXTURE_ENGINE, "set E2E_FIXTURE_ENGINE=1 with fixture-enabled web and workers");

test("sets up monitoring, runs it and inspects the evidence", async ({ page }) => {
  await signUp(page, "Monitor Tester", uniqueEmail("monitor"));
  const slug = await createOrganization(page, `Monitor Org ${Date.now()}`);

  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill("acme-monitor.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByText("Set up AI visibility monitoring")).toBeVisible();

  await page.getByRole("link", { name: "Competitors", exact: true }).click();
  await page.getByLabel("Competitor name").fill("Rival");
  await page.getByRole("button", { name: "Add competitor" }).click();
  await expect(page.getByRole("cell", { name: "Rival", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Prompts", exact: true }).click();
  await page.getByLabel("Prompt", { exact: true }).fill("best analytics tools for startups");
  await page.getByRole("button", { name: "Add prompt" }).click();
  await expect(page.getByRole("cell", { name: "best analytics tools for startups" })).toBeVisible();

  await page.getByRole("link", { name: "Visibility", exact: true }).click();
  await page.getByRole("button", { name: "Run monitoring now" }).click();

  const fixtureRow = page.getByRole("row").filter({ hasText: "fixture" }).filter({ hasText: "succeeded" });
  await expect(fixtureRow).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText("Visibility by prompt")).toBeVisible();
  await expect(page.getByText("What changed")).toBeVisible();
  await expect(page.getByText("How AI describes Acme")).toBeVisible();
  await expect(page.getByText(/No analyzed answers yet/)).toBeVisible();

  await page.getByLabel("Automatic monitoring").selectOption("daily");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Monitoring scheduled daily")).toBeVisible();
  await expect(page.getByText(/Next automatic run:/)).toBeVisible();

  // Leave no live schedule behind in the shared development database.
  await page.getByLabel("Automatic monitoring").selectOption("off");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Automatic monitoring turned off")).toBeVisible();
  await fixtureRow.getByRole("link").click();
  await expect(page.getByText("Synthetic test data", { exact: true })).toBeVisible();
  await expect(page.getByText("Neither your brand nor tracked competitors were mentioned.")).toBeVisible();
  await expect(page.getByText(/^Not analyzed\./)).toBeVisible();

  // Competitor discovery scans collected answers (synthetic extractor: this answer names no companies).
  await page.getByRole("link", { name: "Competitors", exact: true }).click();
  await expect(page.getByText("Suggested competitors")).toBeVisible();
  // The scheduler may have collected a second answer while daily monitoring was briefly on.
  await page.getByRole("button", { name: /^Scan \d+ answers?$/ }).click();
  await expect(page.getByText("No likely competitors found in the scanned answers.")).toBeVisible({ timeout: 45_000 });

  // A battlecard needs evidence; one synthetic answer naming nobody is not enough.
  await page.getByRole("row", { name: /Rival/ }).getByRole("link", { name: "Battlecard" }).click();
  await page.getByRole("button", { name: "Generate battlecard" }).click();
  await expect(page.getByText(/Not enough evidence yet/)).toBeVisible({ timeout: 45_000 });

  // FactCheck: register a claim; the synthetic answer says nothing about Acme's price.
  await page.getByRole("link", { name: "Back to competitors" }).click();
  await page.getByRole("link", { name: "Facts", exact: true }).click();
  await page.getByLabel("Claim", { exact: true }).fill("Acme Pro costs $49 per month.");
  await page.getByLabel("Source URL (optional)").fill("https://acme-monitor.example/pricing");
  await page.getByRole("button", { name: "Add claim" }).click();
  await expect(page.getByText("Claim added")).toBeVisible();
  await expect(page.getByRole("table", { name: "Claims" }).getByText("Acme Pro costs $49 per month.")).toBeVisible();
  await expect(page.getByText("No contradictions found.")).toBeVisible();
});
