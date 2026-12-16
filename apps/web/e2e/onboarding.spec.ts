import { expect, test } from "@playwright/test";
import { createOrganization, PASSWORD, signUp, uniqueEmail } from "./helpers";

test("a new user signs up, creates an organization and manages a brand", async ({ page }) => {
  const email = uniqueEmail("onboard");
  await signUp(page, "Grace Hopper", email);
  const slug = await createOrganization(page, `Hopper Labs ${Date.now()}`);

  await expect(page.getByText("You are signed in as owner.")).toBeVisible();
  await page.getByRole("link", { name: "Notifications", exact: true }).first().click();
  await expect(page.getByText("No notifications")).toBeVisible();
  await page.getByRole("link", { name: "Preferences", exact: true }).click();
  const brandGained = page.getByLabel("A brand newly appears in an AI answer");
  await expect(brandGained).toBeChecked();
  await brandGained.uncheck();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Alert preferences saved")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("A brand newly appears in an AI answer")).not.toBeChecked();
  await expect(page.getByLabel("A brand drops out of an AI answer")).toBeChecked();
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.getByRole("link", { name: "Add your first brand" }).click();

  await page.getByLabel("Brand name").fill("Hopper Analytics");
  await page.getByLabel("Primary domain").fill("https://www.Hopper-Analytics.com/pricing");
  await page.getByRole("button", { name: "Create brand" }).click();

  await expect(page.getByRole("heading", { name: "Hopper Analytics" })).toBeVisible();
  await expect(page.getByText("hopper-analytics.com")).toBeVisible();

  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByLabel("Description (optional)").fill("Product analytics for growth teams");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Brand saved")).toBeVisible();

  await page.getByRole("link", { name: "Workspace settings" }).click();
  await page.getByRole("link", { name: "Brands", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Brands", level: 1 })).toBeVisible();
  await expect(page.getByRole("cell", { name: "hopper-analytics.com" })).toBeVisible();

  await page.getByRole("link", { name: "Audit log" }).click();
  await expect(page.getByRole("cell", { name: "brand.created" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "organization.created" })).toBeVisible();

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);

  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(new RegExp(`/o/${slug}$`));
});

test("rejects a duplicate brand domain with a clear message", async ({ page }) => {
  await signUp(page, "Dup Tester", uniqueEmail("dup"));
  const slug = await createOrganization(page, `Dup Org ${Date.now()}`);

  const addBrand = async (name: string) => {
    await page.goto(`/o/${slug}/brands/new`);
    await page.getByLabel("Brand name").fill(name);
    await page.getByLabel("Primary domain").fill("dup-example.com");
    await page.getByRole("button", { name: "Create brand" }).click();
  };

  await addBrand("Brand one");
  await expect(page.getByRole("heading", { name: "Brand one" })).toBeVisible();
  await addBrand("Brand two");
  await expect(page.getByText("A brand with this domain already exists in this organization")).toBeVisible();
});
