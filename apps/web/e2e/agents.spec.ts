import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

// Needs the workers process with fixture models.
test.skip(!process.env.E2E_EXTERNAL || !process.env.E2E_FIXTURE_ENGINE, "needs workers with fixture models");

test("runs a workflow that waits for approval, then completes after approval", async ({ page }) => {
  await signUp(page, "Agent Tester", uniqueEmail("agents"));
  const slug = await createOrganization(page, `Agents Org ${Date.now()}`);
  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill("acme-agents.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Acme" })).toBeVisible();

  // A digest runs straight through.
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  await page.getByLabel("Name").fill("Digest");
  await page.getByLabel("Template").selectOption({ label: "Visibility digest" });
  await page.getByRole("button", { name: "Create workflow" }).click();
  await expect(page.getByRole("list", { name: "Workflow steps" })).toContainText("Notify the team");
  await page.getByRole("button", { name: "Run now" }).click();
  const steps = page.getByRole("list", { name: "Steps" });
  await expect(page.getByText(/Run of version 1/)).toBeVisible();
  await expect(steps).toContainText("tell_team", { timeout: 45_000 });
  await expect(page.getByText("succeeded", { exact: true }).first()).toBeVisible({ timeout: 15_000 });

  // The opportunity review stops at its approval step (no opportunities: it ends at the condition).
  await page.getByRole("link", { name: "Digest" }).click();
  await page.getByRole("link", { name: "All workflows" }).click();
  await page.getByLabel("Name").fill("Weekly review");
  await page.getByLabel("Template").selectOption({ label: "Weekly opportunity review" });
  await page.getByRole("button", { name: "Create workflow" }).click();
  await page.getByLabel("Workflow definition").fill(
    JSON.stringify({
      version: 1,
      start: "visibility",
      nodes: [
        { id: "visibility", type: "tool", tool: "visibility_overview", next: "approve" },
        { id: "approve", type: "approval", title: "Send the update?", next: "tell_team" },
        { id: "tell_team", type: "notify", title: "Update approved", next: null },
      ],
    }),
  );
  await page.getByRole("button", { name: "Save new version" }).click();
  await expect(page.getByText("Saved version 2")).toBeVisible();
  await page.getByRole("button", { name: "Run now" }).click();
  await expect(page.getByText("Approval needed: Send the update?")).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText("If approved, the run continues with: tell_team (notify).")).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(steps).toContainText("tell_team", { timeout: 45_000 });
  await expect(page.getByText(/^Run of version 2/)).toBeVisible();
});
