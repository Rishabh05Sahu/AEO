import { randomBytes } from "node:crypto";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import {
  clientReportEmailJob,
  createReportLink,
  listReportLinks,
  revokeReportLink,
  setReportSchedule,
  updateReportBranding,
} from "@statwide/domain/client-reports";
import { setEmailTransportOverride, type EmailMessage } from "@statwide/domain/email";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import { enqueueJob, executeDelivery } from "@statwide/jobs";
import { resolveTenantById } from "@statwide/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue } from "../setup/recording-queue";

let org: TenantFixture;
let brandId: string;
let sent: (EmailMessage & { from: string })[];
const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "reports.client-report-email")!;

async function deliver(linkId: string) {
  const queue = recordingQueue();
  await enqueueJob(
    queue,
    clientReportEmailJob,
    { linkId },
    { organizationId: org.organizationId, idempotencyKey: `t:${Math.random()}` },
  );
  for (const envelope of queue.sent) await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 });
}
const makeDue = (id: string) =>
  getOwnerDb().reportLink.update({ where: { id }, data: { nextSendAt: new Date(Date.now() - 60_000) } });

beforeEach(async () => {
  await resetDatabase();
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.APP_URL = "https://reports.example";
  sent = [];
  setEmailTransportOverride((m) => {
    sent.push(m);
    return Promise.resolve();
  });
  org = await createTenant("Growth Agency");
  brandId = (await createBrand(org.ctx, { name: "Snitch", domain: "snitch.com" })).id;
  await updateReportBranding(org.ctx, { name: "Growth Agency Ltd" });
});
afterEach(() => {
  setEmailTransportOverride(undefined);
  delete process.env.SECRETS_ENCRYPTION_KEY;
});

describe("scheduled client reports (A16)", () => {
  it("emails the white-label summary and link to each recipient once per date", async () => {
    const link = await createReportLink(org.ctx, brandId, { name: "Snitch team" });
    const schedule = await setReportSchedule(org.ctx, link.id, {
      frequency: "weekly",
      recipients: "ceo@snitch.test, CMO@snitch.test ceo@snitch.test",
    });
    expect(schedule.recipients).toEqual(["ceo@snitch.test", "cmo@snitch.test"]);
    expect((await listReportLinks(org.ctx, brandId))[0]).toMatchObject({ frequency: "weekly", schedulable: true });

    // Not due yet: nothing is sent.
    await deliver(link.id);
    expect(sent).toHaveLength(0);

    await makeDue(link.id);
    await deliver(link.id);
    expect(sent.map((m) => m.to)).toEqual(["ceo@snitch.test", "cmo@snitch.test"]);
    const owner = await getOwnerDb().user.findUniqueOrThrow({ where: { id: org.userId } });
    expect(sent[0]!.replyTo).toBe(owner.email);
    expect(sent[0]!.from).toContain("Growth Agency Ltd");
    expect(sent[0]!.text).toContain(`https://reports.example/r/${link.token}`);
    expect(sent[0]!.text).not.toContain("Statwide");
    // A retry of the same date sends nothing; the link moved to next Monday and was not marked viewed.
    await deliver(link.id);
    expect(sent).toHaveLength(2);
    const [row] = await getOwnerDb().reportLink.findMany();
    expect(row!.nextSendAt!.getUTCDay()).toBe(1);
    expect(row!.lastSentAt).not.toBeNull();
    expect(row!.lastViewedAt).toBeNull();
  });

  it("stops for revoked links, refuses bad input, and is admin-only", async () => {
    const link = await createReportLink(org.ctx, brandId, { name: "Client" });
    await expect(
      setReportSchedule(org.ctx, link.id, { frequency: "weekly", recipients: "not-an-email" }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const eleven = Array.from({ length: 11 }, (_, i) => `p${i}@x.test`).join(",");
    await expect(
      setReportSchedule(org.ctx, link.id, { frequency: "monthly", recipients: eleven }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const member = await seedUser("Member");
    await seedMembership(org.organizationId, member.id, "member");
    const memberCtx = await resolveTenantById(member.id, org.organizationId);
    await expect(setReportSchedule(memberCtx, link.id, { frequency: "off" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const other = await createTenant("Other Org");
    await expect(setReportSchedule(other.ctx, link.id, { frequency: "off" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await setReportSchedule(org.ctx, link.id, { frequency: "monthly", recipients: "a@x.test" });
    await revokeReportLink(org.ctx, link.id);
    await makeDue(link.id);
    await deliver(link.id);
    expect(sent).toHaveLength(0);
    expect((await getOwnerDb().reportLink.findFirst())!.frequency).toBeNull();

    // Links made before sealed tokens existed cannot be scheduled.
    const old = await createReportLink(org.ctx, brandId, { name: "Old" });
    await getOwnerDb().reportLink.update({ where: { id: old.id }, data: { tokenSealed: null } });
    await expect(
      setReportSchedule(org.ctx, old.id, { frequency: "weekly", recipients: "a@x.test" }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });
});
