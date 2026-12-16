import { randomBytes } from "node:crypto";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import { setCmsHttpOverride, type CmsRequest } from "@statwide/domain/content";
import { JOB_REGISTRATIONS, setWorkerQueue } from "@statwide/domain/jobs";
import {
  beginCrmInstall,
  completeCrmInstall,
  createTrackingSite,
  disconnectCrm,
  getRevenue,
  requestCrmSync,
} from "@statwide/domain/revenue";
import { executeDelivery } from "@statwide/jobs";
import { resolveTenantById } from "@statwide/tenancy";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

let org: TenantFixture;
let brandId: string;
let queue: RecordingQueue;
let calls: CmsRequest[];
const SF = "https://acme.my.salesforce.com";
const reply = (status: number, body: unknown) => Promise.resolve({ status, body: JSON.stringify(body) });

async function drain() {
  while (queue.sent.length) {
    const envelope = queue.sent.shift()!;
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    if (jobName === "crm.sync") await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 });
  }
}

/** Simulated Salesforce: token endpoint and SOQL with one follow-up page. */
function salesforce(request: CmsRequest) {
  const url = new URL(request.url);
  if (url.pathname === "/services/oauth2/token")
    return reply(200, {
      access_token: "sf-access-token-123456",
      refresh_token: "sf-refresh-token-123456",
      instance_url: SF,
      id: "https://login.salesforce.com/id/00D000000000001AAA/005000000000001AAA",
    });
  if (url.pathname === "/services/data/v62.0/query/next-page")
    return reply(200, {
      done: true,
      records: [
        { Id: "003B", Email: "Bob@Buyer.test", CreatedDate: "2026-11-02T10:00:00.000+0000", LeadSource: "ChatGPT" },
      ],
    });
  const q = url.searchParams.get("q") ?? "";
  if (q.includes("FROM Organization")) return reply(200, { done: true, records: [{ DefaultCurrencyIsoCode: "INR" }] });
  if (q.includes("FROM Lead"))
    return reply(200, {
      done: true,
      records: [
        { Id: "00Q1", Email: "lead@buyer.test", CreatedDate: "2026-11-01T10:00:00.000+0000", LeadSource: "Web" },
      ],
    });
  if (q.includes("FROM Contact"))
    return reply(200, {
      done: false,
      nextRecordsUrl: "/services/data/v62.0/query/next-page",
      records: [{ Id: "003A", Email: "ann@buyer.test", CreatedDate: "2026-11-01T10:00:00.000+0000", LeadSource: null }],
    });
  if (q.includes("FROM Opportunity"))
    return reply(200, {
      done: true,
      records: [
        {
          Id: "006A",
          Name: "Big deal",
          Amount: 250000,
          CreatedDate: "2026-11-03T10:00:00.000+0000",
          CloseDate: "2026-11-20",
          IsClosed: true,
          IsWon: true,
          OpportunityContactRoles: { records: [{ ContactId: "003B", IsPrimary: true }] },
        },
        {
          Id: "006B",
          Name: "No contact",
          Amount: 10,
          CreatedDate: "2026-11-03T10:00:00.000+0000",
          CloseDate: null,
          IsClosed: false,
          IsWon: false,
          OpportunityContactRoles: null,
        },
      ],
    });
  return reply(404, {});
}

/** Simulated Zoho (India data centre): no leads (204), two contact pages, one deal. */
function zoho(request: CmsRequest) {
  const url = new URL(request.url);
  if (url.pathname === "/oauth/v2/token")
    return reply(200, {
      access_token: "zoho-access-token-123",
      ...(request.body?.includes("authorization_code") ? { refresh_token: "zoho-refresh-token-123" } : {}),
      api_domain: "https://www.zohoapis.in",
      expires_in: 3600,
    });
  if (url.pathname === "/crm/v8/org") return reply(200, { org: [{ id: "60001234", currency: "Indian Rupee - INR" }] });
  if (url.pathname === "/crm/v8/Leads") return Promise.resolve({ status: 204, body: "" });
  if (url.pathname === "/crm/v8/Contacts")
    return url.searchParams.get("page_token")
      ? reply(200, {
          data: [
            { id: "c2", Email: "zed@buyer.test", Created_Time: "2026-11-05T10:00:00+05:30", Lead_Source: "Perplexity" },
          ],
          info: { more_records: false },
        })
      : reply(200, {
          data: [{ id: "c1", Email: "kim@buyer.test", Created_Time: "2026-11-04T10:00:00+05:30" }],
          info: { more_records: true, next_page_token: "tok2" },
        });
  if (url.pathname === "/crm/v8/Deals")
    return reply(200, {
      data: [
        {
          id: "d1",
          Deal_Name: "Retainer",
          Amount: 90000,
          Stage: "Closed Won",
          Created_Time: "2026-11-06T10:00:00+05:30",
          Closing_Date: "2026-11-25",
          Contact_Name: { id: "c2" },
        },
      ],
      info: { more_records: false },
    });
  return reply(404, {});
}

beforeAll(() => {
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  Object.assign(process.env, {
    SALESFORCE_CLIENT_ID: "sf-id",
    SALESFORCE_CLIENT_SECRET: "sf-secret",
    ZOHO_CLIENT_ID: "z-id",
    ZOHO_CLIENT_SECRET: "z-secret",
  });
});
afterAll(() => {
  for (const k of [
    "SECRETS_ENCRYPTION_KEY",
    "SALESFORCE_CLIENT_ID",
    "SALESFORCE_CLIENT_SECRET",
    "ZOHO_CLIENT_ID",
    "ZOHO_CLIENT_SECRET",
  ])
    delete process.env[k];
});
beforeEach(async () => {
  await resetDatabase();
  calls = [];
  queue = recordingQueue();
  setWorkerQueue(recordingQueue());
  org = await createTenant("CRM Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" });
});
afterEach(() => {
  setCmsHttpOverride(undefined);
  setWorkerQueue(undefined);
});

describe("Salesforce and Zoho CRM (C3.2)", () => {
  it("connects Salesforce with PKCE and syncs leads, contacts and opportunities as hashed records", async () => {
    const http = (r: CmsRequest) => (calls.push(r), salesforce(r));
    setCmsHttpOverride(http);
    const { url, state } = await beginCrmInstall(org.ctx, "salesforce", brandId, {
      orgSlug: "x",
      redirectUri: "https://app.test/cb",
    });
    expect(url).toContain("https://login.salesforce.com/services/oauth2/authorize?");
    expect(url).toContain("code_challenge_method=S256");
    await expect(
      completeCrmInstall(org.ctx, http, queue, new URLSearchParams({ code: "c", state: "wrong" }), state),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    const connection = await completeCrmInstall(
      org.ctx,
      http,
      queue,
      new URLSearchParams({ code: "c", state: state.nonce }),
      state,
    );
    expect(connection.externalAccountId).toBe("00D000000000001AAA");
    expect(calls[0]!.body).toContain(`code_verifier=${state.verifier}`);
    await drain();

    const db = getOwnerDb();
    expect(await db.revenueContact.count()).toBe(3);
    const deals = await db.revenueDeal.findMany();
    expect(deals).toEqual([expect.objectContaining({ externalId: "salesforce:006A", status: "won", currency: "INR" })]);
    expect(deals[0]!.contactId).not.toBeNull();
    expect((await db.revenueContact.findFirst({ where: { selfReported: { not: null } } }))?.selfReported).toBe(
      "Salesforce lead source: ChatGPT",
    );
    expect(JSON.stringify(await db.revenueContact.findMany())).not.toContain("buyer.test");
    const crm = (await getRevenue(org.ctx, brandId)).crm.oauth.find((o) => o.provider === "salesforce")!;
    expect(crm.connection).toMatchObject({ connected: true, accountId: "00D000000000001AAA" });
    expect(crm.connection!.statusMessage).toContain("1 deals without a contact email skipped");
    // Every API call went to the instance with the bearer token, never in the URL.
    expect(
      calls
        .filter((c) => c.url.startsWith(SF))
        .every((c) => c.headers.authorization === "Bearer sf-access-token-123456"),
    ).toBe(true);
    expect(calls.some((c) => c.url.includes("sf-access-token"))).toBe(false);

    await disconnectCrm(org.ctx, brandId, "salesforce");
    await expect(requestCrmSync(org.ctx, queue, brandId, "salesforce")).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("connects Zoho on the account's own data centre, follows page tokens and refreshes tokens", async () => {
    const http = (r: CmsRequest) => (calls.push(r), zoho(r));
    setCmsHttpOverride(http);
    const { state } = await beginCrmInstall(org.ctx, "zoho", brandId, {
      orgSlug: "x",
      redirectUri: "https://app.test/cb",
    });
    const query = new URLSearchParams({ code: "c", state: state.nonce, "accounts-server": "https://accounts.zoho.in" });
    const connection = await completeCrmInstall(org.ctx, http, queue, query, state);
    expect(connection.externalAccountId).toBe("60001234");
    expect(calls[0]!.url).toBe("https://accounts.zoho.in/oauth/v2/token");
    await drain();
    const db = getOwnerDb();
    expect(await db.revenueContact.count()).toBe(2);
    expect(await db.revenueDeal.findMany()).toEqual([
      expect.objectContaining({ externalId: "zoho:d1", status: "won", currency: "INR" }),
    ]);
    expect(
      calls
        .filter((c) => c.url.startsWith("https://www.zohoapis.in"))
        .every((c) => c.headers.authorization === "Zoho-oauthtoken zoho-access-token-123"),
    ).toBe(true);

    // An expired token is refreshed on the same accounts server; the refresh token is kept.
    calls.length = 0;
    const row = await db.crmConnection.findFirstOrThrow({ where: { provider: "zoho" } });
    const { sealCrmTokens } = await import("../../packages/domain/src/revenue/crm-oauth/token-store");
    await db.crmConnection.update({
      where: { id: row.id },
      data: {
        secret: sealCrmTokens(org.organizationId, {
          accessToken: "old-token-xxxxxxxx",
          expiresAt: Date.now() - 1000,
          refreshToken: "zoho-refresh-token-123",
          apiBase: "https://www.zohoapis.in",
          authBase: "https://accounts.zoho.in",
        }),
      },
    });
    await requestCrmSync(org.ctx, queue, brandId, "zoho");
    await drain();
    expect(calls[0]!.url).toBe("https://accounts.zoho.in/oauth/v2/token");
    expect(calls[0]!.body).toContain("refresh_token=zoho-refresh-token-123");
  });

  it("never sends the code to a foreign accounts server, and is admin-only", async () => {
    const http = (r: CmsRequest) => (calls.push(r), zoho(r));
    setCmsHttpOverride(http);
    const { state } = await beginCrmInstall(org.ctx, "zoho", brandId, {
      orgSlug: "x",
      redirectUri: "https://app.test/cb",
    });
    const query = new URLSearchParams({ code: "c", state: state.nonce, "accounts-server": "https://evil.test" });
    await completeCrmInstall(org.ctx, http, queue, query, state);
    expect(calls[0]!.url).toBe("https://accounts.zoho.com/oauth/v2/token");
    const m = await seedUser("Member");
    await seedMembership(org.organizationId, m.id, "member");
    const member = await resolveTenantById(m.id, org.organizationId);
    await expect(
      beginCrmInstall(member, "salesforce", brandId, { orgSlug: "x", redirectUri: "https://a" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
