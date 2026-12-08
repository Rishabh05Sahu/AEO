import { expect, test } from "@playwright/test";
import { createOrganization, signUp, uniqueEmail } from "./helpers";

test("plans work: project, tasks, tracked metric with baseline, comments and activity", async ({ page }) => {
  await signUp(page, "Planner", uniqueEmail("planner"));
  const slug = await createOrganization(page, `Planning Org ${Date.now()}`);
  await page.goto(`/o/${slug}/brands/new`);
  await page.getByLabel("Brand name").fill("Acme");
  await page.getByLabel("Primary domain").fill("acme-plan.example");
  await page.getByRole("button", { name: "Create brand" }).click();
  await expect(page.getByRole("heading", { name: "Acme" })).toBeVisible();

  if (process.env.E2E_EXTERNAL) {
    // With workers running, detection completes (no answers yet, so nothing is found).
    await page.getByRole("link", { name: "Opportunities", exact: true }).click();
    await page.getByRole("button", { name: "Find opportunities now" }).click();
    await expect(page.getByText(/Last run .*\(succeeded\)/)).toBeVisible({ timeout: 45_000 });
  }

  await page.getByRole("link", { name: "Projects", exact: true }).click();
  await page.getByLabel("Name").fill("Win comparison questions");
  await page.getByLabel("Objective").fill("Appear in answers to 'Acme vs Rival'.");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("link", { name: "Back to projects" })).toBeVisible();
  await expect(page.getByText("Win comparison questions").first()).toBeVisible();

  await page.getByLabel("Task", { exact: true }).fill("Publish a comparison page");
  await page.getByLabel("Assignee").selectOption({ label: "Planner" });
  await page.getByRole("button", { name: "Add task" }).click();
  const tasks = page.getByRole("list", { name: "Tasks" });
  await expect(tasks).toContainText("Publish a comparison page");
  await expect(tasks).toContainText("To do · Planner");
  await tasks.getByRole("button", { name: "Start" }).click();
  await expect(tasks).toContainText("In progress");
  await tasks.getByRole("button", { name: "Done" }).click();
  await expect(tasks).toContainText("Done · Planner");

  await page.getByRole("button", { name: "Track metric" }).click();
  const results = page.getByRole("table", { name: "Results" });
  await expect(results).toContainText("Brand mention rate");
  await expect(results).toContainText("0 answers");
  await expect(results).toContainText("Needs 5+ answers in both");

  await page.getByLabel("Comment").fill("Draft is in Content Studio.");
  await page.getByRole("button", { name: "Comment" }).click();
  await expect(page.getByRole("list", { name: "Comments" })).toContainText("Draft is in Content Studio.");
  await expect(page.getByRole("list", { name: "Activity" })).toContainText("task done: Publish a comparison page");
});
