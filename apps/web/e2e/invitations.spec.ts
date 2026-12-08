import { expect, test } from "@playwright/test";
import { createOrganization, PASSWORD, signUp, uniqueEmail } from "./helpers";

test("an owner invites a teammate who joins through the link", async ({ browser }) => {
  const owner = await browser.newPage();
  await signUp(owner, "Team Owner", uniqueEmail("owner"));
  const slug = await createOrganization(owner, `Team Org ${Date.now()}`);

  const inviteeEmail = uniqueEmail("teammate");
  await owner.goto(`/o/${slug}/settings/team`);
  await owner.getByLabel("Email to invite").fill(inviteeEmail);
  await owner.getByLabel("Role").selectOption("viewer");
  await owner.getByRole("button", { name: "Create invitation link" }).click();
  const link = (await owner.getByTestId("invite-link").textContent()) ?? "";
  expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
  await expect(owner.getByRole("cell", { name: inviteeEmail })).toBeVisible();

  // A separate browser context: the invitee has no session.
  const inviteeContext = await browser.newContext();
  const invitee = await inviteeContext.newPage();
  await invitee.goto(new URL(link).pathname);
  await expect(invitee.getByText(/invited to join Team Org .* as viewer/)).toBeVisible();
  await invitee.getByRole("link", { name: "Create account" }).click();
  await invitee.getByLabel("Full name").fill("New Teammate");
  await invitee.getByLabel("Work email").fill(inviteeEmail);
  await invitee.getByLabel("Password").fill(PASSWORD);
  await invitee.getByRole("button", { name: "Create account" }).click();

  await expect(invitee).toHaveURL(/\/invite\//);
  await invitee.getByRole("button", { name: "Accept invitation" }).click();
  await expect(invitee).toHaveURL(new RegExp(`/o/${slug}$`));
  await expect(invitee.getByText("You are signed in as viewer.")).toBeVisible();

  // The link is single-use.
  await invitee.goto(new URL(link).pathname);
  await expect(invitee.getByText("This invitation is accepted")).toBeVisible();

  await owner.reload();
  await expect(owner.getByRole("cell", { name: inviteeEmail })).toBeVisible();
  await expect(owner.getByRole("columnheader", { name: "Invited email" })).toHaveCount(0);
  await inviteeContext.close();
});
