import { randomBytes } from "node:crypto";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { createBrand } from "@acknowleg/domain/brands";
import { setCmsHttpOverride } from "@acknowleg/domain/content";
import { JOB_REGISTRATIONS, setWorkerQueue } from "@acknowleg/domain/jobs";
import {
  beginHubSpotInstall,
  completeHubSpotInstall,
  createTrackingSite,
  getRevenue,
  type HubSpotInstallState,
  recordTrackingEvent,
  requestCrmSync,
} from "@acknowleg/domain/revenue";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeHubSpot } from "../setup/fake-hubspot";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

const CLIENT = { clientId: "hs-client-id", clientSecret: "hs-client-secret" };
const REDIRECT = "https://app.example/api/integrations/hubspot/callback";
let org: TenantFixture;
let member: TenantContext;
let brandId: string;
let key: string;
let hub: ReturnType<typeof fakeHubSpot>;
let queue: RecordingQueue;

const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
const HOUR = 3_600_000;

async function drain() {
  while (queue.sent.length) {
    const envelope = queue.sent.shift()!;
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 });
  }
}

async function connect(ctx: TenantContext) {
  const { state } = await beginHubSpotInstall(ctx, brandId, { orgSlug: "x", redirectUri: REDIRECT });
  const query = new URLSearchParams({ code: "good-code", state: state.nonce });
  return completeHubSpotInstall(ctx, hub.http, queue, query, state);
}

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
  hub = fakeHubSpot({ ...CLIENT, hubId: 4242, currency: "EUR" });
  setCmsHttpOverride(hub.http);
  queue = recordingQueue();
  setWorkerQueue(queue);
  org = await createTenant("HubSpot Org");
  const m = await seedUser("Marketer");
  await seedMembership(org.organizationId, m.id, "member");
  member = await resolveTenantById(m.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" })).publicKey;
});
afterEach(() => {
  setCmsHttpOverride(undefined);
  setWorkerQueue(undefined);
  vi.restoreAllMocks();
});

describe("HubSpot connection (Phase 12)", () => {
  it("connects with OAuth, syncs paged contacts and deals, and attributes them", async () => {
    // A ChatGPT visitor who signs up as ann@example.com.
    await recordTrackingEvent(
      { k: key, a: "ann-browser", t: "pageview", u: "https://acme.com/pricing", r: "https://chatgpt.com/" },
      { origin: null, now: new Date(Date.now() - 2 * HOUR) },
    );
    await recordTrackingEvent(
      { k: key, a: "ann-browser", t: "identify", u: "https://acme.com/signup", e: "ann@example.com" },
      { origin: null },
    );
    for (let i = 0; i < 148; i++)
      hub.contacts.push({ id: `c${i}`, email: `filler${i}@example.org`, createdate: iso(48 * HOUR) });
    hub.contacts.push({
      id: "ann",
      email: "Ann@Example.com",
      createdate: iso(2 * HOUR - 60_000),
      lifecyclestage: "customer",
    });
    hub.contacts.push({ id: "bo", email: "bo@example.com", createdate: iso(5 * HOUR), source: "AI_REFERRALS" });
    hub.deals.push({
      id: "901",
      dealname: "Ann Pro",
      amount: "12000",
      createdate: iso(HOUR),
      closedate: iso(HOUR / 2),
      won: true,
      contactId: "ann",
    });
    hub.deals.push({ id: "902", dealname: "Orphan", amount: "10", createdate: iso(HOUR), contactId: "nobody" });

    const { url } = await beginHubSpotInstall(org.ctx, brandId, { orgSlug: "x", redirectUri: REDIRECT });
    expect(url).toContain("https://app.hubspot.com/oauth/authorize?client_id=hs-client-id");
    expect(url).toContain("scope=oauth%20crm.objects.contacts.read%20crm.objects.deals.read");
    const connection = await connect(org.ctx);
    expect(connection.externalAccountId).toBe("4242");
    const row = await getOwnerDb().crmConnection.findUniqueOrThrow({ where: { id: connection.id } });
    expect(row.secret).not.toContain(hub.accessToken);
    expect(row.secret).not.toContain("hs-refresh-token-1");
    expect(JSON.stringify(await getOwnerDb().auditLog.findMany())).not.toContain(hub.accessToken);

    await drain();
    expect(await getOwnerDb().crmConnection.findUniqueOrThrow({ where: { id: connection.id } })).toMatchObject({
      status: "ok",
      statusMessage: "Synced 150 contacts and 1 deals; 1 deals without a contact email skipped",
    });
    const revenue = await getRevenue(org.ctx, brandId, { days: 30 });
    expect(revenue.funnel!.byClass.direct).toMatchObject({ leads: 1, wonDeals: 1, revenue: { EUR: "12000.00" } });
    expect(revenue.funnel!.byClass.influenced.leads).toBe(1);
    expect(revenue.crm.hubspot).toMatchObject({ connected: true, accountId: "4242" });
    const stored = await getOwnerDb().$queryRawUnsafe<unknown[]>("SELECT * FROM revenue_contacts");
    expect(JSON.stringify(stored)).not.toMatch(/example\.(com|org)/);
  });

  it("refreshes the 30-minute token and asks to reconnect when HubSpot revokes it", async () => {
    const connection = await connect(org.ctx);
    await drain();
    hub.expireAccessToken();
    const later = Date.now() + HOUR;
    vi.spyOn(Date, "now").mockReturnValue(later);
    await requestCrmSync(org.ctx, queue, brandId);
    await drain();
    expect(hub.refreshes).toEqual(["hs-refresh-token-1"]);
    expect((await getOwnerDb().crmConnection.findUniqueOrThrow({ where: { id: connection.id } })).status).toBe("ok");

    hub.expireAccessToken();
    hub.revokeRefreshToken();
    vi.spyOn(Date, "now").mockReturnValue(later + HOUR);
    await requestCrmSync(org.ctx, queue, brandId);
    await drain().catch(() => undefined);
    expect(await getOwnerDb().crmConnection.findUniqueOrThrow({ where: { id: connection.id } })).toMatchObject({
      status: "failed",
      secret: null,
    });
  });

  it("rejects forged, stale or mismatched callbacks and non-admins", async () => {
    await expect(beginHubSpotInstall(member, brandId, { orgSlug: "x", redirectUri: REDIRECT })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const { state } = await beginHubSpotInstall(org.ctx, brandId, { orgSlug: "x", redirectUri: REDIRECT });
    const call = (q: Record<string, string>, s: HubSpotInstallState | null = state) =>
      completeHubSpotInstall(org.ctx, hub.http, queue, new URLSearchParams(q), s);
    await expect(call({ code: "good-code", state: "forged" })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(call({ code: "good-code", state: state.nonce }, null)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await expect(
      call({ code: "good-code", state: state.nonce }, { ...state, userId: member.userId }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      call({ code: "good-code", state: state.nonce }, { ...state, issuedAt: Date.now() - HOUR }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(call({ error: "access_denied", state: state.nonce })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(await getOwnerDb().crmConnection.count()).toBe(0);
  });
});
