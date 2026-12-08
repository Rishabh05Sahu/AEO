import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

test("public pages are reachable without signing in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("AI assistants");
  await page.getByRole("link", { name: "Pricing" }).first().click();
  await expect(page.getByLabel("Starter plan")).toContainText("$99");
  await expect(page.getByLabel("Growth plan")).toContainText("$399");
  for (const [path, heading] of [
    ["/terms", "Terms of service"],
    ["/privacy", "Privacy policy"],
    ["/refunds", "Refund policy"],
    ["/contact", "Contact"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByText("Paddle").first()).toBeVisible();
  }
});

test("an owner exports the organization's data and then deletes it", async ({ page }) => {
  await signUp(page, "Lifecycle Owner", uniqueEmail("lifecycle"));
  const slug = await createOrganization(page, "Lifecycle E2E");
  await page.goto(`/o/${slug}/settings/organization`);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download export" }).click();
  const download = await downloadPromise;
  const exported = JSON.parse(await readFile(await download.path(), "utf8")) as {
    format: string;
    organization: { slug: string };
  };
  expect(exported).toMatchObject({ format: "acknowleg-organization-export", organization: { slug } });

  await page.getByLabel("Type Lifecycle E2E to confirm").fill("wrong name");
  await page.getByRole("button", { name: "Delete organization permanently" }).click();
  await expect(page.getByText("Type the organization name exactly")).toBeVisible();
  await page.getByLabel("Type Lifecycle E2E to confirm").fill("Lifecycle E2E");
  await page.getByRole("button", { name: "Delete organization permanently" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  const response = await page.goto(`/o/${slug}`);
  expect(response?.status()).toBe(404);
});
