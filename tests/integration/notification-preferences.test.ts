import { FixtureAdapter, setAnswerEngineOverride, type FixtureAnswer } from "@acknowleg/answer-engines";
import { withTenantUser } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedBrand, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { getMyAlertPreferences, listNotifications, updateMyAlertPreferences } from "@acknowleg/domain/notifications";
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

/** Produces one brand_lost change for the brand. */
async function dropBrandFromAnswer() {
  for (const text of ["Acme leads the market.", "Other tools lead the market."]) {
    answer = { text, citations: [] };
    const queue = recordingQueue();
    await requestPromptRuns(org.ctx, queue, brandId);
    for (const envelope of queue.sent) await executeDelivery(registration!, envelope, { retryCount: 0, retryLimit: 2 });
  }
}

beforeEach(async () => {
  await resetDatabase();
  setAnswerEngineOverride([new FixtureAdapter(() => answer)]);
  org = await createTenant("Prefs Org");
  const viewerUser = await seedUser("Viewer");
  await seedMembership(org.organizationId, viewerUser.id, "viewer");
  viewer = await resolveTenantById(viewerUser.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createPrompt(org.ctx, brandId, { text: "best analytics tools" });
});

afterEach(() => setAnswerEngineOverride(undefined));

describe("alert preferences", () => {
  it("defaults to every alert enabled", async () => {
    expect(await getMyAlertPreferences(viewer)).toEqual({ disabledKinds: [], mutedBrandIds: [] });
  });

  it("suppresses a disabled alert kind for that member only", async () => {
    await updateMyAlertPreferences(viewer, { disabledKinds: ["visibility.brand_lost"], mutedBrandIds: [] });
    await dropBrandFromAnswer();
    expect(await listNotifications(viewer)).toHaveLength(0);
    expect(await listNotifications(org.ctx)).toHaveLength(1);
  });

  it("suppresses alerts for a muted brand", async () => {
    await updateMyAlertPreferences(viewer, { disabledKinds: [], mutedBrandIds: [brandId] });
    await dropBrandFromAnswer();
    expect(await listNotifications(viewer)).toHaveLength(0);
    expect(await getOwnerDb().notification.count()).toBe(1);
  });

  it("validates kinds and rejects brands from other organizations", async () => {
    await expect(
      updateMyAlertPreferences(viewer, { disabledKinds: ["nope"], mutedBrandIds: [] }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    const other = await createTenant("Other Org");
    const foreignBrand = await seedBrand(other.organizationId, "other.com");
    await expect(
      updateMyAlertPreferences(viewer, { disabledKinds: [], mutedBrandIds: [foreignBrand.id] }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("lets members change only their own preferences, enforced by the database", async () => {
    await expect(
      withTenantUser(org.organizationId, viewer.userId, (tx) =>
        tx.notificationPreference.create({
          data: { organizationId: org.organizationId, userId: org.userId, disabledKinds: ["visibility.brand_lost"] },
        }),
      ),
    ).rejects.toThrow(/row-level security/i);

    await updateMyAlertPreferences(org.ctx, { disabledKinds: ["visibility.brand_gained"], mutedBrandIds: [] });
    const tampered = await withTenantUser(org.organizationId, viewer.userId, (tx) =>
      tx.notificationPreference.updateMany({ where: { userId: org.userId }, data: { disabledKinds: [] } }),
    );
    expect(tampered.count).toBe(0);
    expect(await getMyAlertPreferences(org.ctx)).toEqual({
      disabledKinds: ["visibility.brand_gained"],
      mutedBrandIds: [],
    });
  });
});
