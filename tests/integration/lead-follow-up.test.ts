import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { updateAssistantSettings } from "@statwide/domain/assistant";
import { createBrand } from "@statwide/domain/brands";
import { setEmailTransportOverride, type EmailMessage } from "@statwide/domain/email";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import {
  FOLLOW_UP_DAILY_CAP,
  getFollowUpSettings,
  recordLead,
  updateFollowUpSettings,
  updateLeadStatus,
} from "@statwide/domain/leads";
import { createTrackingSite } from "@statwide/domain/revenue";
import { executeDelivery } from "@statwide/jobs";
import { resolveTenantById, type TenantContext } from "@statwide/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

let org: TenantFixture;
let member: TenantContext;
let brandId: string;
let key: string;
let queue: RecordingQueue;
let emails: (EmailMessage & { from: string })[];

const ORIGIN = "https://www.acme.com";
const DAY = 86_400_000;
const followUps = () => emails.filter((m) => m.subject.startsWith("Thanks"));
const submit = (body: Record<string, unknown>) =>
  recordLead({ k: key, u: `${ORIGIN}/contact?ref=x`, f: "Contact", ...body }, { origin: ORIGIN, queue });

async function drain() {
  for (const envelope of queue.sent.splice(0)) {
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 });
  }
}

const SETTINGS = {
  enabled: true,
  subject: "Thanks {first_name}, we got your message",
  body: "Hi {first_name},\n\nWe will call you within one working day.\n\nThe Acme team",
  replyTo: "sales@acme.com",
};

beforeEach(async () => {
  await resetDatabase();
  emails = [];
  setEmailTransportOverride((m) => {
    emails.push(m);
    return Promise.resolve();
  });
  queue = recordingQueue();
  org = await createTenant("Follow-up Org");
  const m = await seedUser("Seller");
  await seedMembership(org.organizationId, m.id, "member");
  member = await resolveTenantById(m.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" })).publicKey;
});
afterEach(() => setEmailTransportOverride(undefined));

describe("instant follow-up email (C2.2)", () => {
  it("is off by default and needs revenue:manage and a written message to turn on", async () => {
    await submit({ email: "buyer@corp.test", name: "Priya" });
    await drain();
    expect(followUps()).toHaveLength(0);

    await expect(updateFollowUpSettings(member, brandId, SETTINGS)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(updateFollowUpSettings(org.ctx, brandId, { enabled: true, subject: "" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await updateFollowUpSettings(org.ctx, brandId, SETTINGS);
    expect(await getFollowUpSettings(member, brandId)).toMatchObject({ followUpEnabled: true, sentToday: 0 });
  });

  it("sends the brand's email once per address, with the booking link, a plain first name and reply-to", async () => {
    await updateFollowUpSettings(org.ctx, brandId, SETTINGS);
    await updateAssistantSettings(org.ctx, brandId, { enabled: false, bookingUrl: "https://cal.example/acme" });
    await submit({ email: "buyer@corp.test", name: "Priya Sharma" });
    await drain();

    const [mail, ...rest] = followUps();
    expect(rest).toHaveLength(0);
    expect(mail).toMatchObject({ to: "buyer@corp.test", replyTo: "sales@acme.com" });
    expect(mail!.subject).toBe("Thanks Priya, we got your message");
    expect(mail!.from).toMatch(/^"Acme" </);
    expect(mail!.text).toContain("Hi Priya,");
    expect(mail!.text).toContain("Book a meeting: https://cal.example/acme");
    expect(mail!.text).toContain("www.acme.com");
    const lead = await getOwnerDb().lead.findFirstOrThrow({ where: { email: "buyer@corp.test" } });
    expect(lead.followUpSentAt).not.toBeNull();

    // A later submission from the same address (outside the 10-minute duplicate window) gets none.
    await getOwnerDb().lead.update({ where: { id: lead.id }, data: { createdAt: new Date(Date.now() - DAY) } });
    await submit({ email: "buyer@corp.test", name: "Priya" });
    await drain();
    expect(followUps()).toHaveLength(1);
  });

  it("never puts a link from the name field into the email, and skips spam and the daily cap", async () => {
    await updateFollowUpSettings(org.ctx, brandId, SETTINGS);
    await submit({ email: "a@corp.test", name: "http://spam.example win" });
    await drain();
    expect(followUps()[0]!.text).toContain("Hi there,");
    expect(followUps()[0]!.text).not.toContain("spam.example");

    // Marked spam before the job runs: nothing sent.
    const { leadId } = await submit({ email: "b@corp.test", name: "Bot" });
    await updateLeadStatus(org.ctx, leadId!, "spam");
    await drain();
    expect(followUps().map((m) => m.to)).toEqual(["a@corp.test"]);

    // Daily cap reached: nothing sent.
    const db = getOwnerDb();
    const site = await db.trackingSite.findFirstOrThrow({ where: { brandId } });
    await db.lead.updateMany({ where: { siteId: site.id }, data: { followUpSentAt: new Date() } });
    const template = await db.lead.findFirstOrThrow({ where: { siteId: site.id } });
    const { id: _id, fields, ...copy } = template;
    await db.lead.createMany({
      data: Array.from({ length: FOLLOW_UP_DAILY_CAP }, (_, i) => ({
        ...copy,
        fields: fields as object,
        email: `cap${i}@corp.test`,
        identityHash: `cap-${i}`,
      })),
    });
    await submit({ email: "c@corp.test", name: "Late" });
    await drain();
    expect(followUps().map((m) => m.to)).toEqual(["a@corp.test"]);
  });
});
