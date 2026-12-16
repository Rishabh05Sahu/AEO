import { createHmac, randomBytes } from "node:crypto";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { createAdAccount, decideBudgetChange, requestBudgetChange } from "@statwide/domain/ads";
import { createBrand } from "@statwide/domain/brands";
import { setCmsHttpOverride } from "@statwide/domain/content";
import { setEmailTransportOverride } from "@statwide/domain/email";
import { JOB_REGISTRATIONS, setWorkerQueue } from "@statwide/domain/jobs";
import { recordLead, updateLeadStatus } from "@statwide/domain/leads";
import {
  beginMetaInstall,
  completeMetaInstall,
  connectLeadPage,
  createAiVisitorAudience,
  getMetaOverview,
  handleMetaWebhook,
  linkMetaAdAccount,
  metaSyncJob,
  requestAudienceSync,
  setConversionsApi,
} from "@statwide/domain/meta";
import { getChannelResults } from "@statwide/domain/results";
import { createTrackingSite, recordTrackingEvent } from "@statwide/domain/revenue";
import { enqueueJob, executeDelivery } from "@statwide/jobs";
import { resolveTenantById, type TenantContext } from "@statwide/tenancy";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fakeMeta } from "../setup/fake-meta";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

const APP = { appId: "meta-app-id", appSecret: "meta-app-secret" };
const ORIGIN = "https://www.acme.com";
let org: TenantFixture;
let brandId: string;
let key: string;
let queue: RecordingQueue;
let meta: ReturnType<typeof fakeMeta>;
let admin2: TenantContext;

async function drain() {
  while (queue.sent.length) {
    const envelope = queue.sent.shift()!;
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 });
  }
}

async function connect(scopes?: string[]) {
  meta = fakeMeta({ ...APP, ...(scopes ? { scopes } : {}) });
  setCmsHttpOverride(meta.http);
  const { url, state } = await beginMetaInstall(org.ctx, brandId, {
    orgSlug: "x",
    redirectUri: "https://app.example/cb",
  });
  expect(url).toContain("ads_management");
  return completeMetaInstall(org.ctx, meta.http, new URLSearchParams({ code: "good-code", state: state.nonce }), state);
}

const metaAccount = () => getOwnerDb().adAccount.findFirstOrThrow({ where: { platform: "meta", source: "api" } });

beforeAll(() => {
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.META_APP_ID = APP.appId;
  process.env.META_APP_SECRET = APP.appSecret;
  // Classic Facebook Login (scope list); a developer's .env may set a login configuration instead.
  delete process.env.META_LOGIN_CONFIG_ID;
});
afterAll(() => {
  for (const k of ["SECRETS_ENCRYPTION_KEY", "META_APP_ID", "META_APP_SECRET"]) delete process.env[k];
});
beforeEach(async () => {
  await resetDatabase();
  queue = recordingQueue();
  setWorkerQueue(queue);
  setEmailTransportOverride(() => Promise.resolve());
  org = await createTenant("Meta Org");
  const a = await seedUser("Second Admin");
  await seedMembership(org.organizationId, a.id, "admin");
  admin2 = await resolveTenantById(a.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" })).publicKey;
});
afterEach(() => {
  setCmsHttpOverride(undefined);
  setWorkerQueue(undefined);
  setEmailTransportOverride(undefined);
});

describe("Meta integration (META-01..06)", () => {
  it("connects with a verified state, stores the token encrypted, and refuses without ads_read", async () => {
    await connect();
    const row = await getOwnerDb().adPlatformConnection.findFirstOrThrow();
    expect(row.secret).not.toContain(meta.USER);
    expect(row).toMatchObject({ externalUserId: "9001", status: "ok" });
    expect(meta.state.urls.join(" ")).not.toContain(meta.USER); // never in URLs
    const overview = await getMetaOverview(org.ctx, brandId);
    expect(overview.adAccounts.map((a) => a.id)).toEqual(["act_111"]);
    expect(overview.pages).toEqual([{ id: "555", name: "Snitch Page" }]);
    expect(overview.connection).not.toHaveProperty("secret");

    const { state } = await beginMetaInstall(org.ctx, brandId, { orgSlug: "x", redirectUri: "https://app.example/cb" });
    await expect(
      completeMetaInstall(admin2, meta.http, new URLSearchParams({ code: "good-code", state: state.nonce }), state),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" }); // another member's state
    await expect(connect(["pages_show_list"])).rejects.toThrow(/ads_read/);
  });

  it("syncs daily spend exactly, replaces restated days, and feeds Results", async () => {
    await connect();
    const today = new Date().toISOString().slice(0, 10);
    meta.state.insights = [
      {
        campaign_name: "Prospecting",
        date_start: today,
        spend: "1234.56",
        impressions: "1000",
        clicks: "40",
        actions: [
          { action_type: "lead", value: "3" },
          { action_type: "offsite_conversion.fb_pixel_lead", value: "3" },
        ],
      },
      { campaign_name: "Retargeting", date_start: today, spend: "0.07", impressions: "10", clicks: "1" },
      { campaign_name: "Prospecting", date_start: "2026-11-20", spend: "10", impressions: "1", clicks: "0" },
    ];
    await linkMetaAdAccount(org.ctx, brandId, "act_111", queue);
    await drain();
    const days = await getOwnerDb().adCampaignDay.findMany({ orderBy: { costMicros: "desc" } });
    expect(days.map((d) => [d.campaign, d.costMicros, String(d.conversions)])).toEqual([
      ["Prospecting", 1_234_560_000n, "3"],
      ["Prospecting", 10_000_000n, "0"],
      ["Retargeting", 70_000n, "0"],
    ]);
    meta.state.insights[0]!.spend = "1300.00";
    await linkMetaAdAccount(org.ctx, brandId, "act_111", queue).catch(() => undefined); // already linked
    await enqueueJob(
      queue,
      metaSyncJob,
      { accountId: (await metaAccount()).id },
      { organizationId: org.organizationId, idempotencyKey: "resync" },
    );
    await drain();
    expect(await getOwnerDb().adCampaignDay.count()).toBe(3);
    const results = await getChannelResults(org.ctx, brandId, { days: 30 });
    // 1300.00 + 0.07 today, plus 10.00 on Nov 20 (inside the 30-day window).
    expect(results.rows.find((r) => r.key === "paid:meta")?.spend.INR).toBe(1_310_070_000n);
  });

  it("applies an approved budget to the named campaign in minor units, and refuses ad-set budgets", async () => {
    await connect();
    const today = new Date().toISOString().slice(0, 10);
    meta.state.insights = ["Prospecting", "Adset budgets"].map((campaign_name) => ({
      campaign_name,
      date_start: today,
      spend: "100",
      impressions: "10",
      clicks: "1",
    }));
    await linkMetaAdAccount(org.ctx, brandId, "act_111", queue);
    await drain();
    const account = await metaAccount();
    const change = await requestBudgetChange(org.ctx, brandId, account.id, {
      campaign: "Prospecting",
      currentDailyBudget: "1000",
      proposedDailyBudget: "1500",
      reason: "Lower cost per lead this week",
    });
    await decideBudgetChange(admin2, queue, brandId, change.id, { decision: "approved" });
    await drain();
    expect(meta.state.budgetUpdates).toEqual([{ id: "c1", daily_budget: "150000" }]);
    expect(await getOwnerDb().adChangeRequest.findUniqueOrThrow({ where: { id: change.id } })).toMatchObject({
      status: "executed",
    });

    const adsets = await requestBudgetChange(org.ctx, brandId, account.id, {
      campaign: "Adset budgets",
      currentDailyBudget: "100",
      proposedDailyBudget: "120",
      reason: "Testing ad set budget refusal",
    });
    await decideBudgetChange(admin2, queue, brandId, adsets.id, { decision: "approved" });
    await drain();
    const refused = await getOwnerDb().adChangeRequest.findUniqueOrThrow({ where: { id: adsets.id } });
    expect(refused.status).toBe("failed");
    expect(refused.result).toMatch(/ad sets/);

    // A report-import account has no connection: still blocked, never sent to Meta.
    const csv = await createAdAccount(org.ctx, brandId, { platform: "meta", name: "CSV only", currency: "INR" });
    const csvImport = await getOwnerDb().adImport.create({
      data: { organizationId: org.organizationId, accountId: csv.id, filename: "r.csv", rows: 1 },
    });
    await getOwnerDb().adCampaignDay.create({
      data: {
        organizationId: org.organizationId,
        accountId: csv.id,
        importId: csvImport.id,
        campaign: "Prospecting",
        day: new Date(`${today}T00:00:00Z`),
        impressions: 1,
        clicks: 0,
        costMicros: 1n,
        conversions: 0,
      },
    });
    const blocked = await requestBudgetChange(org.ctx, brandId, csv.id, {
      campaign: "Prospecting",
      currentDailyBudget: "100",
      proposedDailyBudget: "150",
      reason: "Should stay blocked",
    });
    await decideBudgetChange(admin2, queue, brandId, blocked.id, { decision: "approved" });
    await drain();
    expect((await getOwnerDb().adChangeRequest.findUniqueOrThrow({ where: { id: blocked.id } })).status).toBe(
      "blocked",
    );
    expect(meta.state.budgetUpdates).toHaveLength(1);
  });

  it("sends hashed lead and CRM events to the pixel only when the Conversions API is on", async () => {
    await connect();
    await recordLead({ k: key, u: `${ORIGIN}/contact`, email: "before@buyer.test" }, { origin: ORIGIN, queue });
    await drain();
    expect(meta.state.events).toHaveLength(0);

    await expect(setConversionsApi(org.ctx, brandId, { enabled: true, pixelId: "" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await setConversionsApi(org.ctx, brandId, { enabled: true, pixelId: "123456789", testCode: "TEST123" });
    await recordTrackingEvent(
      { k: key, a: "visitor-capi-0001", t: "pageview", u: `${ORIGIN}/`, r: "https://chatgpt.com/" },
      { origin: ORIGIN },
    );
    const lead = await recordLead(
      {
        k: key,
        a: "visitor-capi-0001",
        u: `${ORIGIN}/contact`,
        email: "Priya@Buyer.test",
        name: "Priya Shah",
        phone: "+91 98765 43210",
      },
      { origin: ORIGIN, queue },
    );
    await drain();
    await updateLeadStatus(org.ctx, lead.leadId!, "won", queue);
    await drain();
    expect(meta.state.events.map((e) => (e.body.data as { event_name: string }[])[0]!.event_name)).toEqual([
      "Lead",
      "ConvertedLead",
    ]);
    const [first, second] = meta.state.events.map((e) => (e.body.data as Record<string, unknown>[])[0]!);
    expect(meta.state.events[0]).toMatchObject({ pixel: "123456789", body: { test_event_code: "TEST123" } });
    expect(first).toMatchObject({ action_source: "website", event_id: `${lead.leadId}:Lead` });
    expect(second).toMatchObject({ action_source: "system_generated", custom_data: { event_source: "crm" } });
    const text = JSON.stringify(meta.state.events);
    expect(text).not.toMatch(/priya|buyer\.test|98765/i);
    expect((first!.user_data as { em: string[] }).em[0]).toMatch(/^[0-9a-f]{64}$/);
    expect((await getOwnerDb().lead.findUniqueOrThrow({ where: { id: lead.leadId! } })).metaEventStatus).toBe("sent");
  });

  it("receives Lead Ads through a signed webhook, once, only for the subscribed page", async () => {
    await connect();
    await connectLeadPage(org.ctx, brandId, "555");
    expect(meta.state.subscriptions).toEqual(["555"]);
    meta.state.leads.set("777001", {
      id: "777001",
      created_time: "2026-12-04T10:00:00+0000",
      form_id: "f1",
      campaign_name: "Lead gen",
      field_data: [
        { name: "email", values: ["ad-lead@buyer.test"] },
        { name: "full_name", values: ["Ad Lead"] },
        { name: "phone_number", values: ["+919876543210"] },
        { name: "budget", values: ["50k"] },
      ],
    });
    const body = JSON.stringify({
      object: "page",
      entry: [{ id: "555", changes: [{ field: "leadgen", value: { leadgen_id: "777001", page_id: "555" } }] }],
    });
    const sign = (raw: string) => `sha256=${createHmac("sha256", APP.appSecret).update(raw).digest("hex")}`;
    expect((await handleMetaWebhook(body, "sha256=bad", queue)).status).toBe("bad signature");
    expect(await handleMetaWebhook(body, sign(body), queue)).toEqual({ status: "ok", queued: 1 });
    await drain();
    await handleMetaWebhook(body, sign(body), queue); // Meta retries
    await drain();
    const leads = await getOwnerDb().lead.findMany();
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({
      email: "ad-lead@buyer.test",
      name: "Ad Lead",
      channel: "paid",
      externalId: "777001",
    });
    expect(leads[0]!.fields).toMatchObject({ budget: "50k", meta_campaign: "Lead gen" });

    const stranger = JSON.stringify({
      object: "page",
      entry: [{ id: "999", changes: [{ field: "leadgen", value: { leadgen_id: "1", page_id: "999" } }] }],
    });
    expect(await handleMetaWebhook(stranger, sign(stranger), queue)).toEqual({ status: "ok", queued: 0 });
  });

  it("rebuilds the AI-sourced-leads audience with hashed emails only", async () => {
    await connect();
    await linkMetaAdAccount(org.ctx, brandId, "act_111", queue);
    await drain();
    await recordTrackingEvent(
      { k: key, a: "visitor-aud-00001", t: "pageview", u: `${ORIGIN}/`, r: "https://chatgpt.com/" },
      { origin: ORIGIN },
    );
    await recordLead(
      { k: key, a: "visitor-aud-00001", u: `${ORIGIN}/c`, email: "ai-lead@buyer.test" },
      { origin: ORIGIN, queue },
    );
    await recordLead({ k: key, u: `${ORIGIN}/c`, email: "plain@buyer.test" }, { origin: ORIGIN, queue });
    await drain();
    await requestAudienceSync(org.ctx, brandId, queue);
    await drain();
    expect(meta.state.audiences).toHaveLength(1);
    expect(meta.state.replaced).toEqual([
      {
        audience: "aud1",
        rows: 1,
        session: expect.objectContaining({ batch_seq: 1, last_batch_flag: true }) as unknown,
      },
    ]);
    expect(JSON.stringify(meta.state.replaced)).not.toContain("buyer.test");
    expect(await getOwnerDb().adPlatformConnection.findFirstOrThrow()).toMatchObject({
      audienceId: "aud1",
      audienceSize: 1,
    });
  });

  it("creates the AI-visitor website audience once, from the pixel rule (C2.6)", async () => {
    await connect();
    await expect(createAiVisitorAudience(org.ctx, brandId, meta.http)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await setConversionsApi(org.ctx, brandId, { enabled: true, pixelId: "123456789" });
    await expect(createAiVisitorAudience(org.ctx, brandId, meta.http)).rejects.toMatchObject({ code: "CONFLICT" });
    await linkMetaAdAccount(org.ctx, brandId, "act_111", queue);
    await drain();
    const member = await seedUser("Member");
    await seedMembership(org.organizationId, member.id, "member");
    await expect(
      createAiVisitorAudience(await resolveTenantById(member.id, org.organizationId), brandId, meta.http),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(await createAiVisitorAudience(org.ctx, brandId, meta.http)).toEqual({ audienceId: "aud1", created: true });
    expect(await createAiVisitorAudience(org.ctx, brandId, meta.http)).toEqual({ audienceId: "aud1", created: false });
    expect(meta.state.audiences).toHaveLength(1);
    const rule = (meta.state.audiences[0] as { rule: { inclusions: unknown; exclusions: unknown } }).rule;
    expect(JSON.stringify(rule.inclusions)).toContain('"value":"AIAssistantVisit"');
    expect(JSON.stringify(rule.exclusions)).toContain('"value":"Purchase"');
    expect(JSON.stringify(rule)).toContain('"id":"123456789"');
    expect((await getMetaOverview(org.ctx, brandId)).connection).toMatchObject({ aiVisitorAudienceId: "aud1" });
  });

  it("marks the connection for reconnection when Meta revokes the token", async () => {
    await connect();
    await linkMetaAdAccount(org.ctx, brandId, "act_111", queue);
    meta.revokeUserToken();
    await drain();
    const account = await metaAccount();
    expect(account.syncError).toMatch(/connect Meta again/);
    const other = await createTenant("Other");
    await expect(getMetaOverview(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
