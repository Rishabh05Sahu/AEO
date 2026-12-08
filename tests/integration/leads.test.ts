import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { setEmailTransportOverride, type EmailMessage } from "@acknowleg/domain/email";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import { deleteLead, leadsCsv, listLeads, recordLead, updateLeadStatus } from "@acknowleg/domain/leads";
import { updateMyAlertPreferences } from "@acknowleg/domain/notifications";
import { createTrackingSite, recordTrackingEvent } from "@acknowleg/domain/revenue";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

let org: TenantFixture;
let member: TenantContext;
let viewer: TenantContext;
let brandId: string;
let key: string;
let queue: RecordingQueue;
let emails: (EmailMessage & { from: string })[];

const NOW = Date.now();
const DAY = 86_400_000;
const at = (offsetMs: number) => new Date(NOW + offsetMs);
const ORIGIN = "https://www.acme.com";

const pageview = (anon: string, now: Date, referrer: string | null = null) =>
  recordTrackingEvent(
    { k: key, a: anon, t: "pageview", u: "https://www.acme.com/pricing", r: referrer },
    { origin: ORIGIN, now },
  );
const submit = (body: Record<string, unknown>, now = at(0), origin: string | null = ORIGIN) =>
  recordLead({ k: key, u: "https://www.acme.com/contact?ref=x", f: "Contact", ...body }, { origin, now, queue });

async function drain() {
  for (const envelope of queue.sent.splice(0)) {
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 });
  }
}

beforeEach(async () => {
  await resetDatabase();
  emails = [];
  setEmailTransportOverride((m) => {
    emails.push(m);
    return Promise.resolve();
  });
  queue = recordingQueue();
  org = await createTenant("Leads Org");
  const m = await seedUser("Seller");
  await seedMembership(org.organizationId, m.id, "member");
  member = await resolveTenantById(m.id, org.organizationId);
  const v = await seedUser("Watcher");
  await seedMembership(org.organizationId, v.id, "viewer");
  viewer = await resolveTenantById(v.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" })).publicKey;
});
afterEach(() => setEmailTransportOverride(undefined));

describe("lead capture (LEAD-01..03)", () => {
  it("labels a lead by AI involvement: direct, assisted, or none", async () => {
    await pageview("visitor-direct-01", at(-60_000), "https://chatgpt.com/");
    expect((await submit({ a: "visitor-direct-01", email: "Ann@Example.com", name: "Ann" })).status).toBe("created");

    await pageview("visitor-assist-01", at(-5 * DAY), "https://www.perplexity.ai/");
    await pageview("visitor-assist-01", at(-60_000), null);
    await submit({ a: "visitor-assist-01", email: "bob@example.com" });

    await pageview("visitor-plain-001", at(-60_000), "https://www.google.com/");
    await submit({ a: "visitor-plain-001", email: "cy@example.com" });
    // Do Not Track: no visitor id, so no visit history.
    await submit({ email: "dee@example.com" });

    const { leads, counts } = await listLeads(org.ctx, brandId);
    const by = Object.fromEntries(leads.map((l) => [l.email, l]));
    expect(by["ann@example.com"]).toMatchObject({
      aiTouch: "direct",
      aiTouchEngine: "ChatGPT",
      channel: "ai",
      name: "Ann",
    });
    expect(by["bob@example.com"]).toMatchObject({ aiTouch: "assisted", aiTouchEngine: "Perplexity" });
    expect(by["cy@example.com"]).toMatchObject({ aiTouch: "none", channel: "search" });
    expect(by["dee@example.com"]).toMatchObject({ aiTouch: "none", channel: "unknown" });
    expect(counts).toEqual({ direct: 1, assisted: 1, none: 2 });

    // The visitor is identified, so CRM attribution can join the same person.
    const visitor = await getOwnerDb().trackedVisitor.findFirstOrThrow({ where: { anonymousId: "visitor-direct-01" } });
    expect(visitor.identityHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("alerts members without contact details, emails sales members with them, and respects preferences", async () => {
    await updateMyAlertPreferences(member, { disabledKinds: [], mutedBrandIds: [] });
    await pageview("visitor-alert-01", at(-60_000), "https://chatgpt.com/");
    await submit({ a: "visitor-alert-01", email: "lead@buyer.test", name: "Lena Buyer", phone: "+91 98765 43210" });

    const notes = await getOwnerDb().notification.findMany({ where: { kind: "lead.captured" } });
    expect(notes).toHaveLength(3); // owner, member, viewer: in-app alerts carry no contact details
    expect(notes[0]?.title).toBe("New lead from ChatGPT");
    expect(JSON.stringify(notes)).not.toContain("lead@buyer.test");
    expect(await getOwnerDb().webhookDelivery.count()).toBe(0); // no endpoints configured

    await drain();
    // Owner and member may see revenue; the viewer may not.
    expect(emails.map((e) => e.to).sort()).toHaveLength(2);
    expect(emails[0]?.subject).toBe("New lead from ChatGPT: Lena Buyer");
    expect(emails[0]?.text).toContain("lead@buyer.test");
    expect(emails[0]?.text).toContain("+91 98765 43210");
    expect(emails.map((e) => e.to)).not.toContain(
      (await getOwnerDb().user.findUniqueOrThrow({ where: { id: viewer.userId } })).email,
    );

    emails = [];
    await updateMyAlertPreferences(member, { disabledKinds: ["lead.captured"], mutedBrandIds: [] });
    await submit({ email: "second@buyer.test" });
    await drain();
    expect(emails).toHaveLength(1); // only the owner now
  });

  it("drops honeypot hits, merges quick repeats, refuses foreign hosts and never stores secret fields", async () => {
    expect(await submit({ email: "bot@spam.test", hp: "http://spam" })).toEqual({ status: "dropped" });
    const first = await submit({
      email: "x@buyer.test",
      fields: { budget: "5000", password: "hunter2", card_number: "4242", csrf_token: "t", plan: "growth" },
    });
    const again = await submit({ email: "X@buyer.test", message: "Call me" }, at(5 * 60_000));
    expect(again).toEqual({ status: "updated", leadId: first.leadId });
    const later = await submit({ email: "x@buyer.test" }, at(20 * 60_000));
    expect(later.status).toBe("created");

    await expect(submit({ email: "y@buyer.test" }, at(0), "https://evil.test")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      recordLead({ k: key, u: "https://evil.test/", email: "y@buyer.test" }, { origin: null }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(submit({ email: "not-an-email" })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      recordLead({ k: "agp_pk_ABCDEFGHIJKLMNOPQRSTUVWX", u: ORIGIN, email: "z@b.test" }, { origin: null }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const stored = await getOwnerDb().lead.findUniqueOrThrow({ where: { id: first.leadId! } });
    expect(stored.fields).toEqual({ budget: "5000", plan: "growth" });
    expect(stored.message).toBe("Call me");
    expect(await getOwnerDb().lead.count()).toBe(2);
  });

  it("enforces permissions and tenant isolation, and exports formula-safe CSV", async () => {
    const lead = await submit({ email: "csv@buyer.test", name: '=HYPERLINK("http://x")' });
    await expect(listLeads(viewer, brandId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await updateLeadStatus(member, lead.leadId!, "qualified");
    await expect(updateLeadStatus(member, lead.leadId!, "bogus")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(deleteLead(member, lead.leadId!)).rejects.toMatchObject({ code: "FORBIDDEN" });

    const csv = await leadsCsv(member, brandId);
    expect(csv.split("\r\n")[0]).toContain("ai_touch");
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain('"qualified"');

    const other = await createTenant("Other Org");
    await expect(updateLeadStatus(other.ctx, lead.leadId!, "won")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await listLeads(other.ctx, brandId)).leads).toHaveLength(0);

    await deleteLead(org.ctx, lead.leadId!);
    expect(await getOwnerDb().lead.count()).toBe(0);
    expect(await getOwnerDb().auditLog.count({ where: { action: { startsWith: "lead." } } })).toBe(2);
  });
});
