import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { EMAIL_OUTBOX } from "../playwright.config";
import { PASSWORD, signUp, uniqueEmail } from "./helpers";

interface OutboxMessage {
  to: string;
  subject: string;
  text: string;
}

/** Newest email sent to `to` whose subject matches, read from the test outbox. */
async function latestEmail(to: string, subject: RegExp): Promise<OutboxMessage> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const files = (await readdir(EMAIL_OUTBOX).catch(() => [])).sort().reverse();
    for (const file of files) {
      const message = JSON.parse(await readFile(join(EMAIL_OUTBOX, file), "utf8")) as OutboxMessage;
      if (message.to === to && subject.test(message.subject)) return message;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No email to ${to} matching ${subject}`);
}

const linkIn = (message: OutboxMessage) => /https?:\/\/\S+/.exec(message.text)?.[0] ?? "";

test("sends a verification email on sign-up and resets a forgotten password", async ({ page }) => {
  const email = uniqueEmail("reset");
  await signUp(page, "Reset Person", email);
  expect(linkIn(await latestEmail(email, /Confirm your email/))).toContain("/api/auth/verify-email");
  await page.context().clearCookies();

  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
  await page.getByLabel("Work email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText("If an account exists");

  // Unknown addresses get the same answer and no email.
  await page.goto("/forgot-password");
  await page.getByLabel("Work email").fill(uniqueEmail("nobody"));
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText("If an account exists");

  await page.goto(linkIn(await latestEmail(email, /Reset your/)));
  await expect(page).toHaveURL(/\/reset-password\?token=/);
  await page.getByLabel("New password").fill("a-brand-new-password-9");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("status")).toContainText("Your password was changed");

  await page.goto("/sign-in");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator('[data-slot="alert"]')).toBeVisible();
  await page.getByLabel("Password").fill("a-brand-new-password-9");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/sign-in/);

  await page.context().clearCookies();
  await page.goto("/reset-password?token=not-a-real-token");
  await page.getByLabel("New password").fill("another-password-123");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.locator('[data-slot="alert"]')).toContainText(/invalid/i);
});
