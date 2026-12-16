import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

// The app runs on localhost in tests; Chrome blocks public sites from calling loopback (Local
// Network Access). The deployed app is public, so this does not apply there.
test.use({
  launchOptions: {
    args: [
      "--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessRespectPreflightResults",
    ],
  },
});

test("the website assistant answers from facts, takes an email, and shows results by source", async ({
  page,
  context,
  baseURL,
}) => {
  await signUp(page, "Assistant Owner", uniqueEmail("assistant"));
  const slug = await createOrganization(page, `Assistant Org ${Date.now()}`);
  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme Chat");
  await page.getByLabel("Primary domain").fill("acme-chat.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Acme Chat" })).toBeVisible();
  const brandUrl = page.url();

  await page.getByRole("link", { name: "Facts", exact: true }).click();
  await page.getByLabel("Claim", { exact: true }).fill("Acme Chat exports reports to CSV.");
  await page.getByRole("button", { name: "Add claim" }).click();
  await expect(page.getByText("Acme Chat exports reports to CSV.", { exact: true })).toBeVisible();

  await page.goto(`${brandUrl}/revenue`);
  await page.getByRole("button", { name: "Set up tracking" }).click();
  const key = /data-key="(agp_pk_[A-Za-z0-9]{24})"/.exec(
    (await page.getByLabel("Tracking snippet").textContent()) ?? "",
  )![1]!;
  await page.getByRole("link", { name: "Assistant", exact: true }).click();
  await page.getByLabel(/Show the assistant/).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Assistant enabled")).toBeVisible();

  const site = "https://www.acme-chat.example";
  await context.route(`${site}/**`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><script async src="${baseURL}/t.js" data-key="${key}" data-assistant></script></head><body><h1>Acme Chat</h1></body></html>`,
    }),
  );
  const visitor = await context.newPage();
  await visitor.goto(`${site}/pricing`, { referer: "https://chatgpt.com/" });
  await visitor.getByRole("button", { name: "Chat" }).click();
  const dialog = visitor.getByRole("dialog", { name: "Chat with Acme Chat" });
  await expect(dialog).toContainText("Ask me anything about Acme Chat");

  await dialog.getByLabel("Your question").fill("Can I export my reports?");
  await dialog.getByRole("button", { name: "Send" }).last().click();
  // Answering from facts needs a model; CI has no key, so it checks the honest fallback instead.
  await expect(dialog).toContainText(
    process.env.OPENAI_API_KEY ? "exports reports to CSV" : "I don't have verified information on that",
  );

  await dialog.getByLabel("Your question").fill("Can I book a demo?");
  await dialog.getByRole("button", { name: "Send" }).last().click();
  await expect(dialog.getByLabel("Your email")).toBeVisible();
  await dialog.getByLabel("Your email").fill("chat-buyer@buyer-co.example");
  await dialog.getByRole("button", { name: "Send" }).first().click();
  await expect(dialog).toContainText("The team will get back to you");

  // The chat's lead appears in Leads, from ChatGPT, and the conversation is linked to it.
  await page.goto(`${brandUrl}/revenue/leads`);
  const row = page.getByRole("row", { name: "Lead chat-buyer@buyer-co.example" });
  await expect(async () => {
    await page.reload();
    await expect(row).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await expect(row).toContainText("AI assistant");
  await expect(row).toContainText("ChatGPT · direct");

  await page.goto(`${brandUrl}/revenue/assistant`);
  const conversations = page.getByRole("list", { name: "Assistant conversations" });
  await expect(conversations).toContainText("Visitor: Can I export my reports?");
  await expect(conversations).toContainText("lead: chat-buyer@buyer-co.example");

  await page.goto(`${brandUrl}/revenue/results`);
  await expect(page.getByRole("row", { name: "ChatGPT results" })).toContainText("1");
});
