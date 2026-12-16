import { randomBytes } from "node:crypto";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import { setCmsHttpOverride, type CmsRequest } from "@statwide/domain/content";
import { setEmailTransportOverride } from "@statwide/domain/email";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import { recordLead, updateFollowUpSettings, updateLeadRouting } from "@statwide/domain/leads";
import { whatsappNumber } from "@statwide/domain/whatsapp";
import { createTrackingSite } from "@statwide/domain/revenue";
import { connectWhatsApp, getWhatsApp, setMyWhatsAppNumber } from "@statwide/domain/whatsapp";
import { executeDelivery } from "@statwide/jobs";
import { resolveTenantById, type TenantContext } from "@statwide/tenancy";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

const TOKEN = "EAAG-test-system-user-token-0123456789";
let org: TenantFixture;
let seller: TenantContext;
let brandId: string;
let key: string;
let queue: RecordingQueue;
let sent: { url: string; auth: string; body: Record<string, unknown> }[];
let graphStatus: number;

const ORIGIN = "https://www.acme.com";
const submit = (email: string, name = "Priya Sharma") =>
  recordLead(
    { k: key, u: `${ORIGIN}/pricing?x=1`, f: "Demo", email, name, phone: "+911234567890" },
    { origin: ORIGIN, queue },
  );

async function drain() {
  const runs = [];
  for (const envelope of queue.sent.splice(0)) {
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 }).catch(() => undefined);
    runs.push(await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } }));
  }
  return runs;
}

beforeAll(() => {
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});
afterAll(() => {
  delete process.env.SECRETS_ENCRYPTION_KEY;
});
beforeEach(async () => {
  await resetDatabase();
  sent = [];
  graphStatus = 200;
  setEmailTransportOverride(() => Promise.resolve());
  setCmsHttpOverride((request: CmsRequest) => {
    sent.push({
      url: request.url,
      auth: request.headers.authorization ?? "",
      body: JSON.parse(request.body ?? "{}") as Record<string, unknown>,
    });
    return Promise.resolve(
      graphStatus === 200
        ? { status: 200, body: '{"messaging_product":"whatsapp","messages":[{"id":"wamid.1"}]}' }
        : { status: graphStatus, body: '{"error":{"message":"Invalid OAuth access token","code":190}}' },
    );
  });
  queue = recordingQueue();
  org = await createTenant("WA Org");
  const s = await seedUser("Seller");
  await seedMembership(org.organizationId, s.id, "member");
  seller = await resolveTenantById(s.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" })).publicKey;
});
afterEach(() => {
  setCmsHttpOverride(undefined);
  setEmailTransportOverride(undefined);
});

const connect = () =>
  connectWhatsApp(org.ctx, { phoneNumberId: "1098765432", accessToken: TOKEN, templateName: "lead_alert" });

describe("WhatsApp lead alerts (C2.4)", () => {
  it("messages opted-in recipients with the template and no contact details", async () => {
    await submit("before@corp.test");
    expect((await drain()).map((r) => r.jobName)).not.toContain("leads.whatsapp-alert");

    await connect();
    await setMyWhatsAppNumber(seller, "+91 98765 43210");
    await submit("buyer@corp.test");
    await drain();

    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toMatch(/graph\.facebook\.com\/v[\d.]+\/1098765432\/messages$/);
    expect(sent[0]!.auth).toBe(`Bearer ${TOKEN}`);
    expect(sent[0]!.body).toMatchObject({
      messaging_product: "whatsapp",
      to: "919876543210",
      type: "template",
      template: {
        name: "lead_alert",
        language: { code: "en" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: "Acme" },
              { type: "text", text: "from the website" },
              { type: "text", text: "Priya" },
              { type: "text", text: "/pricing" },
            ],
          },
        ],
      },
    });
    const body = JSON.stringify(sent[0]!.body);
    expect(body).not.toContain("buyer@corp.test");
    expect(body).not.toContain("1234567890");
    // The token is stored encrypted, never in clear.
    expect(JSON.stringify(await getOwnerDb().whatsappConnection.findMany())).not.toContain(TOKEN);
  });

  it("goes to the lead's owner only when routing is on", async () => {
    await connect();
    await setMyWhatsAppNumber(seller, "+919876543210");
    await setMyWhatsAppNumber(org.ctx, "+14155550100");
    await updateLeadRouting(org.ctx, brandId, { enabled: true, userIds: [seller.userId] });
    await submit("routed@corp.test");
    await drain();
    expect(sent.map((s) => s.body.to)).toEqual(["919876543210"]);
  });

  it("marks the connection when Meta refuses the token, and validates input", async () => {
    await connect();
    await setMyWhatsAppNumber(seller, "+919876543210");
    graphStatus = 401;
    await submit("x@corp.test");
    const runs = await drain();
    expect(runs.find((r) => r.jobName === "leads.whatsapp-alert")!.status).toBe("failed");
    expect((await getWhatsApp(org.ctx)).connection).toMatchObject({ status: "error" });

    await expect(setMyWhatsAppNumber(seller, "98765")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      connectWhatsApp(seller, { phoneNumberId: "1", accessToken: TOKEN, templateName: "x" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      connectWhatsApp(org.ctx, { phoneNumberId: "1098765432", accessToken: TOKEN, templateName: "Bad Name" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});

describe("WhatsApp follow-up to new leads (C2.2)", () => {
  const lead = (email: string, opts: { wa?: boolean; phone?: string } = {}) =>
    recordLead(
      { k: key, u: `${ORIGIN}/demo`, email, name: "Priya Sharma", phone: opts.phone ?? "+91 98765-43210", wa: opts.wa },
      { origin: ORIGIN, queue },
    );
  const followUps = () => sent.filter((r) => (r.body.template as { name: string }).name === "lead_follow_up");

  it("sends the approved template only to opted-in leads with an international number, once per number", async () => {
    await connect();
    await updateFollowUpSettings(org.ctx, brandId, {
      enabled: false,
      whatsappTemplate: "lead_follow_up",
      whatsappLanguage: "en_US",
    });
    await lead("priya@buyer.test", { wa: true });
    await lead("nooptin@buyer.test");
    await lead("local@buyer.test", { wa: true, phone: "98765 43210" });
    await drain();
    expect(followUps()).toHaveLength(1);
    expect(followUps()[0]!.body).toMatchObject({
      to: "919876543210",
      template: {
        name: "lead_follow_up",
        language: { code: "en_US" },
        components: [{ type: "body", parameters: [{ text: "Priya" }, { text: "Acme" }] }],
      },
    });
    // The same number again within 30 days: no second message.
    await lead("priya.again@buyer.test", { wa: true });
    await drain();
    expect(followUps()).toHaveLength(1);
    expect(await getOwnerDb().lead.count({ where: { whatsappOptIn: true } })).toBe(3);
  });

  it("does nothing when the template is off or WhatsApp is not connected", async () => {
    await updateFollowUpSettings(org.ctx, brandId, { enabled: false, whatsappTemplate: "lead_follow_up" });
    await lead("a@buyer.test", { wa: true });
    await drain();
    await connect();
    await updateFollowUpSettings(org.ctx, brandId, { enabled: false, whatsappTemplate: "" });
    await lead("b@buyer.test", { wa: true, phone: "+44 7700 900123" });
    await drain();
    expect(followUps()).toHaveLength(0);
    await expect(
      updateFollowUpSettings(org.ctx, brandId, { enabled: false, whatsappTemplate: "Bad Name" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("normalizes numbers without guessing a country", () => {
    expect(whatsappNumber("+91 98765-43210")).toBe("+919876543210");
    expect(whatsappNumber("0044 (7700) 900.123")).toBe("+447700900123");
    expect(whatsappNumber("98765 43210")).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
  });
});
