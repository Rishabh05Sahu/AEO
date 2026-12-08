import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

// Needs web + workers started with ANSWER_ENGINE_FIXTURES=1 (synthetic suggester, no provider cost).
test.skip(!process.env.E2E_FIXTURE_ENGINE, "set E2E_FIXTURE_ENGINE=1 with fixture-enabled web and workers");

test("suggests prompts, then adds one and dismisses another", async ({ page }) => {
  await signUp(page, "Discovery Tester", uniqueEmail("discovery"));
  const slug = await createOrganization(page, `Discovery Org ${Date.now()}`);

  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill("acme-discovery.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await page.getByRole("link", { name: "Prompts", exact: true }).click();

  await page.getByLabel("What do you sell?").fill("product analytics");
  await page.getByRole("button", { name: "Suggest prompts" }).click();

  const list = page.getByRole("list", { name: "Suggestions to review" });
  const best = list.getByRole("listitem").filter({ hasText: "What are the best product analytics tools?" });
  const team = list.getByRole("listitem").filter({ hasText: "Which product analytics tool suits a small team?" });
  await expect(best).toBeVisible({ timeout: 45_000 });
  await expect(best.getByText("Synthetic test data")).toBeVisible();
  await expect(page.getByText(/Last run: 2 new of 2 proposed by fixture/)).toBeVisible();

  await best.getByRole("button", { name: "Add prompt" }).click();
  await expect(page.getByRole("cell", { name: "What are the best product analytics tools?" })).toBeVisible();
  await expect(best).toHaveCount(0);

  await team.getByRole("button", { name: "Dismiss" }).click();
  await expect(list).toHaveCount(0);
  await expect(page.getByRole("cell", { name: "Which product analytics tool suits a small team?" })).toHaveCount(0);
});
