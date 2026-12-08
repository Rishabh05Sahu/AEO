import { FixtureAdapter, setAnswerEngineOverride, type FixtureAnswer } from "@acknowleg/answer-engines";
import { withTenant, withTenantUser } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import {
  countUnreadNotifications,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@acknowleg/domain/notifications";
import { createPrompt } from "@acknowleg/domain/prompts";
import { requestPromptRuns } from "@acknowleg/domain/visibility";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "visibility.run-prompt");
if (!registration) throw new Error("run-prompt job not registered");

let answer: FixtureAnswer;
let org: TenantFixture;
let viewer: TenantContext;
let brandId: string;

async function runOnce() {
  const queue = recordingQueue();
  await requestPromptRuns(org.ctx, queue, brandId);
  for (const envelope of queue.sent) await executeDelivery(registration!, envelope, { retryCount: 0, retryLimit: 2 });
}

beforeEach(async () => {
  await resetDatabase();
  answer = { text: "Acme leads the market.", citations: [] };
  setAnswerEngineOverride([new FixtureAdapter(() => answer)]);
  org = await createTenant("Alert Org");
  const viewerUser = await seedUser("Viewer");
  await seedMembership(org.organizationId, viewerUser.id, "viewer");
  viewer = await resolveTenantById(viewerUser.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createPrompt(org.ctx, brandId, { text: "best analytics tools" });
});

afterEach(() => setAnswerEngineOverride(undefined));

describe("visibility alerts", () => {
  it("notifies every member when the brand drops out of an answer", async () => {
    await runOnce();
    answer = { text: "Other tools lead the market.", citations: [] };
    await runOnce();

    for (const ctx of [org.ctx, viewer]) {
      const [notification] = await listNotifications(ctx);
      expect(notification).toMatchObject({
        kind: "visibility.brand_lost",
        title: "Acme dropped out of the answer (was #1)",
        body: 'fixture · "best analytics tools".',
        readAt: null,
      });
      expect(notification?.link).toMatch(new RegExp(`^brands/${brandId}/answers/[0-9a-f-]{36}$`));
    }
  });

  it("does not notify for improvements or neutral changes", async () => {
    answer = { text: "Rival and Acme are both options.", citations: [] };
    await runOnce();
    answer = {
      text: "Rival and Acme are both options.",
      citations: [{ url: "https://g2.com", title: null, inline: true }],
    };
    await runOnce();
    expect(await getOwnerDb().answerChange.count()).toBe(1);
    expect(await getOwnerDb().notification.count()).toBe(0);
  });
});

describe("notification privacy", () => {
  beforeEach(async () => {
    await runOnce();
    answer = { text: "No brands here.", citations: [] };
    await runOnce();
  });

  it("lets each member read and dismiss only their own notifications", async () => {
    const [mine] = await listNotifications(viewer);
    expect(await countUnreadNotifications(viewer)).toBe(1);
    await expect(markNotificationRead(org.ctx, mine!.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await countUnreadNotifications(viewer)).toBe(1);

    await markNotificationRead(viewer, mine!.id);
    expect(await countUnreadNotifications(viewer)).toBe(0);
    expect(await countUnreadNotifications(org.ctx)).toBe(1);
    expect(await markAllNotificationsRead(org.ctx)).toBe(1);
  });

  it("is enforced by the database, not only by query filters", async () => {
    expect(await withTenant(org.organizationId, (tx) => tx.notification.count())).toBe(0);
    const visibleToViewer = await withTenantUser(org.organizationId, viewer.userId, (tx) =>
      tx.notification.findMany({ select: { userId: true } }),
    );
    expect(visibleToViewer).toEqual([{ userId: viewer.userId }]);
    const tampered = await withTenantUser(org.organizationId, viewer.userId, (tx) =>
      tx.notification.updateMany({ where: { userId: org.userId }, data: { readAt: new Date() } }),
    );
    expect(tampered.count).toBe(0);

    const other = await createTenant("Other Org");
    expect(await withTenantUser(other.organizationId, other.userId, (tx) => tx.notification.count())).toBe(0);
  });
});
