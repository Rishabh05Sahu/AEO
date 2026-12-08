import { randomBytes } from "node:crypto";
import { getOwnerDb, resetDatabase } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { setCmsHttpOverride } from "@acknowleg/domain/content";
import { setEmailTransportOverride } from "@acknowleg/domain/email";
import { JOB_REGISTRATIONS, setWorkerQueue } from "@acknowleg/domain/jobs";
import { contactProperties, recordLead, setLeadPush } from "@acknowleg/domain/leads";
import { beginHubSpotInstall, completeHubSpotInstall, createTrackingSite, getRevenue } from "@acknowleg/domain/revenue";
import { executeDelivery } from "@acknowleg/jobs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fakeHubSpot } from "../setup/fake-hubspot";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

const CLIENT = { clientId: "hs-client-id", clientSecret: "hs-client-secret" };
const ORIGIN = "https://www.acme.com";
let org: TenantFixture;
let brandId: string;
let key: string;
let queue: RecordingQueue;
let hub: ReturnType<typeof fakeHubSpot>;

async function drain() {
  while (queue.sent.length) {
    const envelope = queue.sent.shift()!;
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 });
  }
}

async function connect(writeContacts: boolean) {
  hub = fakeHubSpot({ ...CLIENT, hubId: 77, writeContacts });
  setCmsHttpOverride(hub.http);
  const { state } = await beginHubSpotInstall(org.ctx, brandId, {
    orgSlug: "x",
    redirectUri: "https://app.example/api/integrations/hubspot/callback",
  });
  await completeHubSpotInstall(
    org.ctx,
    hub.http,
    queue,
    new URLSearchParams({ code: "good-code", state: state.nonce }),
    state,
  );
  queue.sent.splice(0); // the first contacts/deals sync is covered by hubspot.test.ts
}

const submit = (body: Record<string, unknown>) =>
  recordLead({ k: key, u: `${ORIGIN}/contact`, ...body }, { origin: ORIGIN, queue });

beforeAll(() => {
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.HUBSPOT_CLIENT_ID = CLIENT.clientId;
  process.env.HUBSPOT_CLIENT_SECRET = CLIENT.clientSecret;
});
afterAll(() => {
  for (const k of ["SECRETS_ENCRYPTION_KEY", "HUBSPOT_CLIENT_ID", "HUBSPOT_CLIENT_SECRET"]) delete process.env[k];
});
beforeEach(async () => {
  await resetDatabase();
  queue = recordingQueue();
  setWorkerQueue(queue);
  setEmailTransportOverride(() => Promise.resolve());
  org = await createTenant("CRM Push Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" })).publicKey;
});
afterEach(() => {
  setCmsHttpOverride(undefined);
  setWorkerQueue(undefined);
  setEmailTransportOverride(undefined);
});

describe("lead push to HubSpot (LEAD-04)", () => {
  it("maps names and leaves blanks out", () => {
    expect(
      contactProperties({ email: "a@b.c", name: "Priya  K. Shah", phone: null, company: "Buyer Co", message: null }),
    ).toEqual({ email: "a@b.c", firstname: "Priya", lastname: "K. Shah", company: "Buyer Co" });
  });

  it("refuses to turn on without contact write access", async () => {
    await connect(false);
    expect((await getRevenue(org.ctx, brandId)).crm.hubspot).toMatchObject({
      canWriteContacts: false,
      pushLeads: false,
    });
    await expect(setLeadPush(org.ctx, brandId, true)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await submit({ email: "nopush@buyer.test" });
    await drain();
    expect(hub.writes).toHaveLength(0);
    expect((await getOwnerDb().lead.findFirstOrThrow()).crmStatus).toBeNull();
  });

  it("creates a contact for a new lead, updates an existing one without blanking it, and records the result", async () => {
    await connect(true);
    await setLeadPush(org.ctx, brandId, true);
    expect((await getRevenue(org.ctx, brandId)).crm.hubspot).toMatchObject({ canWriteContacts: true, pushLeads: true });

    const first = await submit({ email: "Priya@Buyer.test", name: "Priya Shah", phone: "+91 98765 43210" });
    expect((await getOwnerDb().lead.findUniqueOrThrow({ where: { id: first.leadId! } })).crmStatus).toBe("pending");
    await drain();
    const contact = hub.written.get("priya@buyer.test")!;
    expect(contact.properties).toMatchObject({
      email: "priya@buyer.test",
      firstname: "Priya",
      lastname: "Shah",
      phone: "+91 98765 43210",
      lifecyclestage: "lead",
    });
    expect(await getOwnerDb().lead.findUniqueOrThrow({ where: { id: first.leadId! } })).toMatchObject({
      crmStatus: "sent",
      crmContactId: contact.id,
    });

    // 20 minutes later (a new lead, not a merge): updates by email, keeps the phone.
    await recordLead(
      { k: key, u: `${ORIGIN}/pricing`, email: "priya@buyer.test", company: "Buyer Co" },
      { origin: ORIGIN, queue, now: new Date(Date.now() + 20 * 60_000) },
    );
    await drain();
    expect(hub.written.get("priya@buyer.test")!.properties).toMatchObject({
      company: "Buyer Co",
      phone: "+91 98765 43210",
      firstname: "Priya",
    });
    expect(hub.writes.map((w) => w.method)).toEqual(["PATCH", "POST", "PATCH"]);

    await setLeadPush(org.ctx, brandId, false);
    await submit({ email: "later@buyer.test" });
    await drain();
    expect(hub.written.has("later@buyer.test")).toBe(false);
  });

  it("records a refusal from HubSpot on the lead instead of retrying forever", async () => {
    await connect(true);
    await setLeadPush(org.ctx, brandId, true);
    hub.expireAccessToken();
    hub.revokeRefreshToken();
    const lead = await submit({ email: "fail@buyer.test" });
    await drain();
    const stored = await getOwnerDb().lead.findUniqueOrThrow({ where: { id: lead.leadId! } });
    expect(stored.crmStatus).toBe("failed");
    expect(stored.crmError).toMatch(/connect HubSpot again/);
  });
});
