import { expect, test, type Page } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

test("unauthenticated visitors are sent to sign-in", async ({ page }) => {
  await page.goto("/o/anything/brands");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("a user cannot reach another organization through the UI or the API", async ({ browser }) => {
  const alice = await browser.newPage();
  await signUp(alice, "Alice Owner", uniqueEmail("alice"));
  const aliceSlug = await createOrganization(alice, `Alice Co ${Date.now()}`);
  await alice.goto(`/o/${aliceSlug}/brands/new`);
  await alice.getByLabel("Brand name").fill("Alice Brand");
  await alice.getByLabel("Primary domain").fill("alice-brand.com");
  await alice.getByRole("button", { name: "Create brand" }).click();
  await expect(alice.getByRole("heading", { name: "Alice Brand" })).toBeVisible();
  const [, , , , brandId] = new URL(alice.url()).pathname.split("/");

  const aliceBrands = await alice.request.get(`/api/v1/orgs/${await orgIdFor(alice, aliceSlug)}/brands`);
  expect(aliceBrands.status()).toBe(200);
  const aliceOrgId = await orgIdFor(alice, aliceSlug);

  const mallory = await browser.newPage();
  await signUp(mallory, "Mallory Other", uniqueEmail("mallory"));
  await createOrganization(mallory, `Mallory Co ${Date.now()}`);

  const pageResponse = await mallory.goto(`/o/${aliceSlug}/brands/${brandId}`);
  expect(pageResponse?.status()).toBe(404);

  const listResponse = await mallory.request.get(`/api/v1/orgs/${aliceOrgId}/brands`);
  expect(listResponse.status()).toBe(404);
  const deleteResponse = await mallory.request.delete(`/api/v1/orgs/${aliceOrgId}/brands/${brandId}`);
  expect(deleteResponse.status()).toBe(404);

  const stillThere = await alice.request.get(`/api/v1/orgs/${aliceOrgId}/brands/${brandId}`);
  expect(stillThere.status()).toBe(200);
});

/** Resolves an organization id the way an API client would. */
async function orgIdFor(page: Page, slug: string): Promise<string> {
  const response = await page.request.get(`/api/v1/me/organizations`);
  const body = (await response.json()) as { data: { id: string; slug: string }[] };
  const match = body.data.find((org) => org.slug === slug);
  if (!match) throw new Error(`organization ${slug} not found for current user`);
  return match.id;
}
