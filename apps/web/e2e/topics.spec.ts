import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

// Needs web + workers started with ANSWER_ENGINE_FIXTURES=1 (synthetic word-overlap embeddings).
test.skip(!process.env.E2E_FIXTURE_ENGINE, "set E2E_FIXTURE_ENGINE=1 with fixture-enabled web and workers");

test("groups prompts into topics, renames a topic and moves a prompt out of it", async ({ page }) => {
  await signUp(page, "Topic Tester", uniqueEmail("topics"));
  const slug = await createOrganization(page, `Topic Org ${Date.now()}`);

  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill("acme-topics.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await page.getByRole("link", { name: "Prompts", exact: true }).click();

  // The fixture embedder compares words, so the first two prompts are near-identical.
  for (const text of ["funnel analysis tools startups", "startups funnel analysis tools", "session replay mobile"]) {
    await page.getByLabel("Prompt", { exact: true }).fill(text);
    await page.getByRole("button", { name: "Add prompt" }).click();
    await expect(page.getByRole("cell", { name: text, exact: true })).toBeVisible();
  }

  await page.getByRole("button", { name: "Group prompts into topics" }).click();
  const topics = page.getByRole("list", { name: "Topics" });
  await expect(topics.getByText("Funnel, analysis, startups", { exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(topics.getByText("Auto-named")).toBeVisible();
  await expect(page.getByText(/3 prompts, 1 topics, 1 not similar to any other · fixture/)).toBeVisible();

  await page.getByLabel("Rename Funnel, analysis, startups").fill("Funnel analysis");
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(topics.getByText("Funnel analysis", { exact: true })).toBeVisible();
  await expect(topics.getByText("Renamed")).toBeVisible();

  await page.getByLabel('Topic for "startups funnel analysis tools"').selectOption("none");
  await page
    .getByRole("row", { name: /startups funnel analysis tools/ })
    .getByRole("button", { name: "Move" })
    .click();
  await expect(page.getByText("Prompt moved")).toBeVisible();
  await expect(topics.getByText("1 prompt", { exact: true })).toBeVisible();
});
