import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString().slice(0, 16).replace("T", " ");

test("tracks an AI-referred visit, imports CRM exports and shows the attributed funnel", async ({ page }) => {
  await signUp(page, "Revenue Tester", uniqueEmail("revenue"));
  const slug = await createOrganization(page, `Revenue Org ${Date.now()}`);
  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill("acme-revenue.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Acme" })).toBeVisible();

  await page.getByRole("link", { name: "Revenue", exact: true }).click();
  await page.getByRole("button", { name: "Set up tracking" }).click();
  const snippet = page.getByLabel("Tracking snippet");
  await expect(snippet).toContainText("/t.js");
  const key = /data-key="(agp_pk_[A-Za-z0-9]{24})"/.exec((await snippet.textContent()) ?? "")![1]!;

  const script = await page.request.get("/t.js");
  expect(script.headers()["content-type"]).toContain("javascript");

  // What the script sends from the customer's site: a visit from ChatGPT, then the sign-up.
  const origin = "https://www.acme-revenue.example";
  const collect = (data: object) =>
    page.request.post("/api/t", {
      headers: { origin, "content-type": "text/plain" },
      data: JSON.stringify({ k: key, a: "e2e-visitor-1", ...data }),
    });
  expect((await collect({ t: "pageview", u: `${origin}/pricing`, r: "https://chatgpt.com/" })).status()).toBe(204);
  expect((await collect({ t: "identify", u: `${origin}/signup`, e: "buyer@acme-customer.example" })).status()).toBe(
    204,
  );
  expect((await collect({ t: "pageview", u: "https://elsewhere.example/" })).status()).toBe(403);

  await page.getByLabel("Contacts export").setInputFiles({
    name: "contacts.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(`Email,Create Date,Lifecycle Stage\nbuyer@acme-customer.example,${minutesAgo(0)},Customer\n`),
  });
  await page.getByRole("button", { name: "Import contacts" }).click();
  await expect(page.getByText("Imported 1 contacts")).toBeVisible();
  await page.getByLabel("Deals export").setInputFiles({
    name: "deals.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `Deal ID,Deal Name,Amount,Deal Stage,Create Date,Close Date,Contact Email\nD-1,Acme Pro,"9,900",Closed Won,${minutesAgo(0)},${minutesAgo(0)},buyer@acme-customer.example\n`,
    ),
  });
  await page.getByRole("button", { name: "Import deals" }).click();
  await expect(page.getByText("Imported 1 deals")).toBeVisible();

  // The worker recomputes attribution; the funnel shows it under "Direct" only.
  const funnel = page.getByRole("table", { name: "AI revenue funnel" });
  await expect(async () => {
    await page.reload();
    // The first amount after the label is the Direct column ("All leads" shows it before attribution runs).
    await expect(funnel.getByRole("row", { name: /^Closed revenue USD 9,900\.00/ })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 45_000 });
  await expect(page.getByRole("table", { name: "AI visits by assistant" })).toContainText("ChatGPT");
  const deals = page.getByRole("list", { name: "Attributed deals" });
  await expect(deals).toContainText("direct");
  await deals.getByText("Acme Pro").click();
  await expect(deals).toContainText("Converting visit");
});
