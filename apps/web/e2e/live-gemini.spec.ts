import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

// Calls the real Gemini API (needs GOOGLE_API_KEY and running workers). Opt-in: it uses quota.
test.skip(!process.env.E2E_LIVE_GEMINI, "set E2E_LIVE_GEMINI=1 with workers running to enable");

test("collects a real Gemini answer and shows its evidence", async ({ page }) => {
  test.setTimeout(180_000);
  await signUp(page, "Live Tester", uniqueEmail("live"));
  const slug = await createOrganization(page, `Live Org ${Date.now()}`);

  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Mixpanel");
  await page.getByLabel("Primary domain").fill("mixpanel.com");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Mixpanel" })).toBeVisible();

  await page.getByRole("link", { name: "Competitors", exact: true }).click();
  for (const [name, domain] of [
    ["Amplitude", "amplitude.com"],
    ["PostHog", "posthog.com"],
  ] as const) {
    await page.getByLabel("Competitor name").fill(name);
    await page.getByLabel("Domain (optional)").fill(domain);
    await page.getByRole("button", { name: "Add competitor" }).click();
    await expect(page.getByRole("cell", { name, exact: true })).toBeVisible();
  }

  await page.getByRole("link", { name: "Prompts", exact: true }).click();
  await page
    .getByLabel("Prompt", { exact: true })
    .fill("What are the best product analytics tools for B2B SaaS startups?");
  await page.getByRole("button", { name: "Add prompt" }).click();

  await page.getByRole("link", { name: "Visibility", exact: true }).click();
  await page.getByRole("button", { name: "Run monitoring now" }).click();

  const geminiRow = page.getByRole("row").filter({ hasText: "gemini" }).filter({ hasText: "succeeded" });
  await expect(geminiRow).toBeVisible({ timeout: 150_000 });
  await expect(page.getByText("By answer engine")).toBeVisible();
  await geminiRow.getByRole("link").click();
  await expect(page.getByText("Model knowledge (no web search)")).toBeVisible();
  await expect(page.getByText("Brands mentioned")).toBeVisible();
  // Sentiment runs in the same job; each label carries a verified quote from the answer.
  // It finishes a few seconds after the run is marked succeeded, so reload until it appears.
  const sentiment = page.getByRole("list", { name: "Sentiment in this answer" });
  await expect(async () => {
    await page.reload();
    await expect(sentiment.getByRole("listitem").first()).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await expect(page.getByText(/Model-estimated by gemini/)).toBeVisible();
});

test("suggests real, unbranded prompts with Gemini", async ({ page }) => {
  test.setTimeout(120_000);
  await signUp(page, "Live Discovery", uniqueEmail("live-discovery"));
  const slug = await createOrganization(page, `Live Discovery ${Date.now()}`);

  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Mixpanel");
  await page.getByLabel("Primary domain").fill("mixpanel.com");
  await page.getByRole("button", { name: "Create brand" }).click();
  await page.getByRole("link", { name: "Prompts", exact: true }).click();

  await page.getByLabel("What do you sell?").fill("product analytics for B2B SaaS companies");
  await page.getByRole("button", { name: "Suggest prompts" }).click();

  const items = page.getByRole("list", { name: "Suggestions to review" }).getByRole("listitem");
  await expect(items.first()).toBeVisible({ timeout: 90_000 });
  await expect(items.first().getByText(/AI-suggested · gemini/)).toBeVisible();
  await expect(page.getByText(/Last run: \d+ new of \d+ proposed by gemini/)).toBeVisible();
  for (const text of await items.allInnerTexts()) expect(text).not.toMatch(/mixpanel/i);
});
