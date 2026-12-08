import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

const report = () => {
  const lines = ["Campaign report", "Campaign,Day,Impr.,Clicks,Cost,Conversions"];
  for (let d = 10; d <= 23; d++) {
    lines.push(`Brand search,2026-11-${d},1000,80,$40.00,4`);
    lines.push(`Competitor terms,2026-11-${d},800,30,$60.00,0`);
  }
  return lines.join("\n");
};

test("imports an ad report, shows metrics and rules, and routes a budget change through approval", async ({ page }) => {
  await signUp(page, "Ads Tester", uniqueEmail("ads"));
  const slug = await createOrganization(page, `Ads Org ${Date.now()}`);
  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill("acme-ads.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Acme" })).toBeVisible();

  await page.getByRole("link", { name: "Ads", exact: true }).click();
  await page.getByLabel("Account name").fill("Acme US");
  await page.getByRole("button", { name: "Add account" }).click();
  await page
    .getByLabel(/Campaign report \(CSV/)
    .setInputFiles({ name: "campaigns.csv", mimeType: "text/csv", buffer: Buffer.from(report()) });
  await page.getByRole("button", { name: "Import report" }).click();
  await expect(page.getByText("Imported 28 rows for 2 campaigns")).toBeVisible();

  const campaigns = page.getByRole("table", { name: "Campaigns" });
  await expect(campaigns.getByRole("row", { name: /Brand search/ })).toContainText("$560.00");
  await expect(page.getByRole("list", { name: "Ad recommendations" })).toContainText(
    "“Competitor terms” spent 840.00 with no conversions",
  );

  await page.getByRole("combobox", { name: "Campaign", exact: true }).selectOption({ label: "Brand search" });
  await page.getByLabel("Current daily budget").fill("50");
  await page.getByLabel("Proposed daily budget").fill("60");
  await page.getByLabel("Reason").fill("CPA well below the account average");
  await page.getByRole("button", { name: "Propose change" }).click();
  const changes = page.getByRole("list", { name: "Budget changes" });
  await expect(changes).toContainText("daily budget 50.00 → 60.00 USD");
  await changes.getByRole("button", { name: "Approve" }).click(); // The owner may approve their own change.
  if (process.env.E2E_EXTERNAL) {
    await expect(changes).toContainText("blocked", { timeout: 45_000 });
    await expect(changes).toContainText("No API connection for this account");
  }
});
