import { randomBytes } from "node:crypto";
import { getOwnerDb, resetDatabase } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import { setCmsHttpOverride, type CmsRequest } from "@statwide/domain/content";
import {
  beginGoogleInstall,
  completeGoogleInstall,
  getSearchDemand,
  requestSearchSync,
  SEARCH_CONSOLE_SCOPE,
} from "@statwide/domain/google";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import { createPrompt } from "@statwide/domain/prompts";
import { executeDelivery } from "@statwide/jobs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

const REDIRECT = "https://app.test/api/integrations/google/callback";
let org: TenantFixture;
let brandId: string;
let queue: RecordingQueue;
let calls: CmsRequest[];
let accessToken: string;
let refreshOk: boolean;
let expiresIn: number;

/** Simulated Google: token endpoint, Search Console sites and search analytics. */
const google = (request: CmsRequest) => {
  calls.push(request);
  const url = new URL(request.url);
  const json = (status: number, body: unknown) => Promise.resolve({ status, body: JSON.stringify(body) });
  if (url.href === "https://oauth2.googleapis.com/token") {
    const form = new URLSearchParams(request.body);
    if (form.get("client_secret") !== "google-secret") return json(401, { error: "invalid_client" });
    if (form.get("grant_type") === "authorization_code" && form.get("code") === "good-code")
      return json(200, {
        access_token: accessToken,
        expires_in: expiresIn,
        refresh_token: "1//refresh-token-abc",
        scope: SEARCH_CONSOLE_SCOPE,
      });
    if (form.get("grant_type") === "refresh_token") {
      if (!refreshOk) return json(400, { error: "invalid_grant" });
      accessToken = "ya29.refreshed-access-token";
      return json(200, { access_token: accessToken, expires_in: 3599, scope: SEARCH_CONSOLE_SCOPE });
    }
    return json(400, { error: "invalid_grant" });
  }
  if (request.headers.authorization !== `Bearer ${accessToken}`) return json(401, { error: { code: 401 } });
  if (url.pathname === "/webmasters/v3/sites")
    return json(200, {
      siteEntry: [
        { siteUrl: "https://www.snitch.com/", permissionLevel: "siteOwner" },
        { siteUrl: "sc-domain:snitch.com", permissionLevel: "siteFullUser" },
        { siteUrl: "sc-domain:other.com", permissionLevel: "siteUnverifiedUser" },
      ],
    });
  if (url.pathname === `/webmasters/v3/sites/${encodeURIComponent("sc-domain:snitch.com")}/searchAnalytics/query`)
    return json(200, {
      rows: [
        { keys: ["oversized cotton shirts"], clicks: 40, impressions: 900, ctr: 0.04, position: 6.2 },
        { keys: ["snitch shirts"], clicks: 700, impressions: 4000, ctr: 0.17, position: 1.1 },
        { keys: ["cargo pants online"], clicks: 3, impressions: 500, ctr: 0.01, position: 18 },
      ],
    });
  return json(404, {});
};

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

async function connect() {
  const { state } = await beginGoogleInstall(org.ctx, brandId, {
    orgSlug: org.ctx.organizationSlug,
    redirectUri: REDIRECT,
  });
  const query = new URLSearchParams({ state: state.nonce, code: "good-code", scope: SEARCH_CONSOLE_SCOPE });
  return completeGoogleInstall(org.ctx, google, queue, query, state);
}

beforeAll(() => {
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.GOOGLE_OAUTH_CLIENT_ID = "google-client";
  process.env.GOOGLE_OAUTH_CLIENT_SECRET = "google-secret";
});
afterAll(() => {
  delete process.env.SECRETS_ENCRYPTION_KEY;
  delete process.env.GOOGLE_OAUTH_CLIENT_ID;
  delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
});
beforeEach(async () => {
  await resetDatabase();
  calls = [];
  accessToken = "ya29.first-access-token";
  refreshOk = true;
  expiresIn = 3599;
  setCmsHttpOverride(google);
  queue = recordingQueue();
  org = await createTenant("GSC Org");
  brandId = (await createBrand(org.ctx, { name: "Snitch", domain: "snitch.com" })).id;
  await createPrompt(org.ctx, brandId, { text: "Best oversized cotton shirts for men in India?" });
});
afterEach(() => setCmsHttpOverride(undefined));

describe("Google Search Console demand (A6)", () => {
  it("connects, picks the domain property, syncs and matches searches to prompts", async () => {
    const { url } = await beginGoogleInstall(org.ctx, brandId, {
      orgSlug: org.ctx.organizationSlug,
      redirectUri: REDIRECT,
    });
    const consent = new URL(url);
    expect(consent.searchParams.get("scope")).toBe(SEARCH_CONSOLE_SCOPE);
    expect(consent.searchParams.get("access_type")).toBe("offline");

    const connection = await connect();
    expect(connection.searchConsoleSite).toBe("sc-domain:snitch.com");
    const [sync] = await drain();
    expect(sync).toMatchObject({ status: "succeeded", output: { queries: 3 } });

    const demand = await getSearchDemand(org.ctx, brandId);
    expect(demand.connection).toMatchObject({ connected: true, searchConsoleSite: "sc-domain:snitch.com" });
    expect(demand.connection!.availableSites).not.toContain("sc-domain:other.com");
    expect(demand.prompts[0]).toMatchObject({ impressions: 900, clicks: 40, queries: 1 });
    expect(demand.brandedImpressions).toBe(4000);
    expect(demand.untracked.map((q) => q.query)).toEqual(["cargo pants online"]);
    // Tokens are stored encrypted.
    expect(JSON.stringify(await getOwnerDb().googleConnection.findMany())).not.toContain("1//refresh-token-abc");
  });

  it("refreshes an expiring token, and asks to reconnect when Google revokes it", async () => {
    expiresIn = 60; // inside the refresh margin
    await connect();
    await drain();
    expect(calls.some((c) => c.body?.includes("grant_type=refresh_token"))).toBe(true);

    expiresIn = 60;
    refreshOk = false;
    await connect();
    queue.sent.splice(0);
    await requestSearchSync(org.ctx, queue, brandId).catch(() => undefined);
    const [failed] = await drain();
    expect(failed!.status).toBe("failed");
    const demand = await getSearchDemand(org.ctx, brandId);
    expect(demand.connection).toMatchObject({ connected: false, status: "failed" });
  });

  it("refuses forged callbacks, non-admins and other organizations", async () => {
    const { state } = await beginGoogleInstall(org.ctx, brandId, {
      orgSlug: org.ctx.organizationSlug,
      redirectUri: REDIRECT,
    });
    await expect(
      completeGoogleInstall(org.ctx, google, queue, new URLSearchParams({ state: "forged", code: "good-code" }), state),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      beginGoogleInstall({ ...org.ctx, role: "member" }, brandId, {
        orgSlug: org.ctx.organizationSlug,
        redirectUri: REDIRECT,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await connect();
    const other = await createTenant("Other Org");
    await expect(getSearchDemand(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
