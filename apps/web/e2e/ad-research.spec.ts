import { expect, test, type Page } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

async function brandWithCompetitor(page: Page, who: string) {
  await signUp(page, `${who} Tester`, uniqueEmail(who.toLowerCase()));
  const slug = await createOrganization(page, `${who} Org ${Date.now()}`);
  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill(`acme-${who.toLowerCase()}.example`);
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Acme" })).toBeVisible();
  await page.getByRole("link", { name: "Competitors", exact: true }).click();
  await page.getByLabel("Competitor name").fill("Rival");
  await page.getByRole("button", { name: "Add competitor" }).click();
  await expect(page.getByRole("cell", { name: "Rival", exact: true })).toBeVisible();
}

test("saves a competitor ad with a screenshot and shows it in the gallery", async ({ page }) => {
  await brandWithCompetitor(page, "AdResearch");
  await page.getByRole("link", { name: "Ads", exact: true }).click();
  await page.getByRole("navigation", { name: "Ads sections" }).getByRole("link", { name: "Competitor ads" }).click();
  await page.getByRole("table", { name: "Competitor ads overview" }).getByRole("link", { name: "Rival" }).click();

  const links = page.getByRole("list", { name: "Ad library links" });
  await expect(links.getByRole("link", { name: /Meta Ad Library/ })).toHaveAttribute(
    "href",
    /facebook\.com\/ads\/library/,
  );

  await page.getByRole("combobox", { name: "Platform" }).selectOption({ label: "LinkedIn" });
  await page.getByLabel("Country seen in (optional)").fill("IN");
  await page.getByLabel("Headline").fill("Rival for Indian startups");
  await page.getByLabel("Ad text").fill("Analytics priced in rupees.");
  await page.getByLabel("Screenshot (optional)").setInputFiles({ name: "ad.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Save ad" }).click();
  await expect(page.getByText("Ad saved")).toBeVisible();

  const gallery = page.getByRole("list", { name: "Competitor ads" });
  await expect(gallery).toContainText("Rival for Indian startups");
  await expect(gallery).toContainText("Saved manually");
  const shot = gallery.getByRole("img", { name: "Screenshot of the Rival ad" });
  await expect(shot).toBeVisible();
  const response = await page.request.get((await shot.getAttribute("src"))!);
  expect(response.headers()["content-type"]).toBe("image/png");
});

test.describe("AI ad copy", () => {
  test.skip(!process.env.E2E_EXTERNAL || !process.env.E2E_FIXTURE_ENGINE, "needs workers with fixture models");

  test("writes drafts from claims, approves one and exports CSV", async ({ page }) => {
    await brandWithCompetitor(page, "AdCopy");
    await page.getByRole("link", { name: "Facts", exact: true }).click();
    for (const claim of ["Acme Pro costs $49 per month.", "Acme is used by 1,200 teams.", "Acme has a free plan."]) {
      await page.getByLabel("Claim", { exact: true }).fill(claim);
      await page.getByRole("button", { name: "Add claim" }).click();
      await expect(page.getByText(claim, { exact: true })).toBeVisible();
    }

    await page.getByRole("link", { name: "Ads", exact: true }).click();
    await page.getByRole("navigation", { name: "Ads sections" }).getByRole("link", { name: "AI ad copy" }).click();
    await page
      .getByRole("combobox", { name: "Platform" })
      .selectOption({ label: "Google Search (responsive search ad)" });
    await page.getByLabel("Objective").fill("Book demos");
    await page.getByLabel("Audience").fill("Marketing leads at SaaS companies");
    await page.getByRole("button", { name: "Write drafts" }).click();

    const variants = page.getByRole("list", { name: "Ad variants" });
    await expect(variants.getByRole("listitem").first()).toBeVisible({ timeout: 45_000 });
    await expect(page.getByText("AI draft: review before running")).toBeVisible();
    await variants.getByRole("button", { name: "Approve" }).first().click();

    const download = page.waitForEvent("download");
    await expect(variants).toContainText("approved");
    await page.getByRole("link", { name: /Export 1 approved/ }).click();
    expect((await download).suggestedFilename()).toMatch(/\.csv$/);
  });
});
