import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import { setEmailTransportOverride, type EmailMessage } from "@statwide/domain/email";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import { weeklyReportJob } from "@statwide/domain/reports";
import { enqueueJob, executeDelivery } from "@statwide/jobs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

let org: TenantFixture;
let brandId: string;
let sent: EmailMessage[];

async function runWeekly(week = "2026-12-07") {
  const queue = recordingQueue();
  await enqueueJob(
    queue,
    weeklyReportJob,
    { week },
    { organizationId: org.organizationId, idempotencyKey: `t:${week}:${Math.random()}` },
  );
  const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "reports.weekly")!;
  for (const envelope of queue.sent) await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 });
}

beforeEach(async () => {
  await resetDatabase();
  sent = [];
  setEmailTransportOverride((m) => {
    sent.push(m);
    return Promise.resolve();
  });
  org = await createTenant("Snitch Org");
  brandId = (await createBrand(org.ctx, { name: "Snitch", domain: "snitch.com" })).id;
  const db = getOwnerDb();
  const connection = await db.cmsConnection.create({
    data: {
      organizationId: org.organizationId,
      brandId,
      kind: "shopify",
      siteUrl: "https://snitch.myshopify.com",
      username: "shop",
    },
  });
  await db.storeOrder.create({
    data: {
      organizationId: org.organizationId,
      brandId,
      connectionId: connection.id,
      externalId: "gid://shopify/Order/1",
      name: "#1001",
      orderedAt: new Date(Date.now() - 2 * 86_400_000),
      currency: "INR",
      totalMicros: 1_499_000_000n,
      channel: "ai",
      aiEngine: "ChatGPT",
      rulesVersion: "channels-v2",
      syncedAt: new Date(),
    },
  });
});
afterEach(() => setEmailTransportOverride(undefined));

describe("weekly report (A16)", () => {
  it("emails revenue to members with revenue access and alerts everyone without revenue figures", async () => {
    const viewer = await seedUser("Viewer");
    await seedMembership(org.organizationId, viewer.id, "viewer");
    const optedOut = await seedUser("Opted out");
    await seedMembership(org.organizationId, optedOut.id, "member");
    await getOwnerDb().notificationPreference.create({
      data: {
        organizationId: org.organizationId,
        userId: optedOut.id,
        disabledKinds: ["report.weekly"],
        mutedBrandIds: [],
      },
    });

    const owner = await getOwnerDb().user.findUniqueOrThrow({ where: { id: org.userId } });
    await runWeekly();
    // Owner only: the viewer may not see revenue, the member switched weekly reports off.
    expect(sent.map((m) => m.to)).toEqual([owner.email]);
    expect(sent[0]!.subject).toContain("weekly report");
    expect(sent[0]!.text).toContain("Snitch: no AI answers collected this week");
    expect(sent[0]!.text).toContain("0 visits, 0 leads, 1 orders, revenue INR 1,499.00");

    const alerts = await getOwnerDb().notification.findMany({ where: { kind: "report.weekly" } });
    expect(alerts.map((a) => a.userId).sort()).toEqual([org.userId, viewer.id].sort());
    expect(alerts[0]!.body).not.toContain("INR");

    // A re-run for the same week does not alert twice.
    await runWeekly();
    expect(await getOwnerDb().notification.count({ where: { kind: "report.weekly" } })).toBe(2);
  });
});
