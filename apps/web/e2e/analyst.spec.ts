import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

// Needs the workers process with fixture models (the synthetic analyst cites each tool result).
test.skip(!process.env.E2E_EXTERNAL || !process.env.E2E_FIXTURE_ENGINE, "needs workers with fixture models");

test("asks the analyst and sees an answer citing the tool results it used", async ({ page }) => {
  await signUp(page, "Analyst Tester", uniqueEmail("analyst"));
  const slug = await createOrganization(page, `Analyst Org ${Date.now()}`);
  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill("acme-analyst.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Acme" })).toBeVisible();

  await page.getByRole("link", { name: "Analyst", exact: true }).click();
  await page.getByLabel("Question").fill("How visible are we in AI answers?");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByText("How visible are we in AI answers?")).toBeVisible();
  await expect(page.getByText("No AI answers were collected in the last 30 days.").first()).toBeVisible({
    timeout: 45_000,
  });

  await page.getByText(/Data used \(\d+ tool results\)/).click();
  const results = page.getByRole("list", { name: "Tool results" });
  await expect(results).toContainText("Visibility overview");
  await expect(page.getByRole("link", { name: "T1", exact: true }).first()).toHaveAttribute("href", /#.+-T1$/);

  await page.getByLabel("Follow-up question").fill("Which opportunities are open?");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByText("No open opportunities.").first()).toBeVisible({ timeout: 45_000 });

  await page.getByRole("link", { name: "All conversations" }).click();
  await expect(page.getByRole("list", { name: "Conversations" })).toContainText("How visible are we in AI answers?");
});
