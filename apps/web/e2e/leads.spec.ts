import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

// In tests the app runs on localhost, and Chrome blocks public sites from loading loopback
// resources (Local Network Access). In production the app is public, so this does not apply.
test.use({
  launchOptions: {
    args: [
      "--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessRespectPreflightResults",
    ],
  },
});

/**
 * The customer's site is simulated on its own origin (Playwright serves the page); the real
 * tracking script from the app captures a marked form and sends the lead cross-origin.
 */
test("captures a website form submission from an AI-referred visitor as a lead", async ({ page, context, baseURL }) => {
  await signUp(page, "Lead Owner", uniqueEmail("leads"));
  const slug = await createOrganization(page, `Leads Org ${Date.now()}`);
  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme Leads");
  await page.getByLabel("Primary domain").fill("acme-leads.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Acme Leads" })).toBeVisible();
  await page.getByRole("link", { name: "Revenue", exact: true }).click();
  await page.getByRole("button", { name: "Set up tracking" }).click();
  const snippet = page.getByLabel("Tracking snippet");
  const key = /data-key="(agp_pk_[A-Za-z0-9]{24})"/.exec((await snippet.textContent()) ?? "")![1]!;
  const leadsUrl = page.url().replace(/\/revenue.*$/, "/revenue/leads");

  const site = "https://www.acme-leads.example";
  await context.route(`${site}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/thanks") return route.fulfill({ contentType: "text/html", body: "<h1>Thanks</h1>" });
    return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><script async src="${baseURL}/t.js" data-key="${key}"></script></head>
<body><form data-lead-form="Demo request" action="/thanks" method="get">
  <label>Email <input type="email" name="email"></label>
  <label>First name <input name="first_name"></label>
  <label>Last name <input name="last_name"></label>
  <label>Company <input name="company"></label>
  <label>Team size <input name="team_size"></label>
  <label>Password <input type="password" name="password"></label>
  <label>Message <textarea name="message"></textarea></label>
  <button>Send</button>
</form></body></html>`,
    });
  });

  const visitor = await context.newPage();
  await visitor.goto(`${site}/demo`, { referer: "https://chatgpt.com/" });
  await expect(visitor.locator("input[name=agp_hp]")).toHaveCount(1); // spam trap added by the script
  const leadPosted = visitor.waitForRequest((r) => r.url().endsWith("/api/leads") && r.method() === "POST");
  await visitor.getByLabel("Email").fill("priya@buyer-co.example");
  await visitor.getByLabel("First name").fill("Priya");
  await visitor.getByLabel("Last name").fill("Shah");
  await visitor.getByLabel("Company").fill("Buyer Co");
  await visitor.getByLabel("Team size").fill("40");
  await visitor.getByLabel("Password").fill("must-not-leave-the-page");
  await visitor.getByLabel("Message").fill("We want a demo next week.");
  await visitor.getByRole("button", { name: "Send" }).click();
  const posted = (await leadPosted).postData() ?? "";
  expect(posted).toContain("priya@buyer-co.example");
  expect(posted).not.toContain("must-not-leave-the-page");
  await expect(visitor.getByRole("heading", { name: "Thanks" })).toBeVisible(); // the form still submits normally

  await page.goto(leadsUrl);
  const row = page.getByRole("row", { name: "Lead priya@buyer-co.example" });
  await expect(async () => {
    await page.reload();
    await expect(row).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await expect(row).toContainText("Priya Shah");
  await expect(row).toContainText("Buyer Co");
  await expect(row).toContainText("ChatGPT · direct");
  await expect(row).toContainText("Demo request");

  await row.getByLabel("Status of priya@buyer-co.example").selectOption("qualified");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Lead updated")).toBeVisible();
  const csv = await page.request.get(`${leadsUrl}/export`);
  expect(await csv.text()).toContain('"qualified"');
});
