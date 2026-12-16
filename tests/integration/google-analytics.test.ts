import { randomBytes } from "node:crypto";
import { getOwnerDb, resetDatabase } from "@statwide/db/testing";
import { createBrand } from "@statwide/domain/brands";
import { setCmsHttpOverride, type CmsRequest } from "@statwide/domain/content";
import {
  ANALYTICS_SCOPE,
  beginGoogleInstall,
  completeGoogleInstall,
  getGa4Comparison,
  requestGoogleSync,
  SEARCH_CONSOLE_SCOPE,
  selectGa4Property,
} from "@statwide/domain/google";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import { createTrackingSite, recordTrackingEvent } from "@statwide/domain/revenue";
import { executeDelivery } from "@statwide/jobs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

const REDIRECT = "https://app.test/api/integrations/google/callback";
const TOKEN = "ya29.analytics-access-token";
let org: TenantFixture;
let brandId: string;
let queue: RecordingQueue;
let granted: string[];
let reports: string[];

const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10).replaceAll("-", "");

/** Simulated Google: token endpoint, Analytics Admin account summaries, Data API reports. */
const google = (request: CmsRequest) => {
  const url = new URL(request.url);
  const json = (status: number, body: unknown) => Promise.resolve({ status, body: JSON.stringify(body) });
  if (url.href === "https://oauth2.googleapis.com/token")
    return json(200, {
      access_token: TOKEN,
      expires_in: 3599,
      refresh_token: "1//refresh-ga4",
      scope: granted.join(" "),
    });
  if (request.headers.authorization !== `Bearer ${TOKEN}`) return json(401, {});
  if (url.pathname === "/webmasters/v3/sites")
    return json(200, { siteEntry: [{ siteUrl: "sc-domain:snitch.com", permissionLevel: "siteOwner" }] });
  if (url.hostname === "analyticsadmin.googleapis.com")
    return json(200, {
      accountSummaries: [
        {
          displayName: "Snitch Pvt Ltd",
          propertySummaries: [
            { property: "properties/111", displayName: "snitch.com" },
            { property: "properties/222", displayName: "Staging" },
          ],
        },
      ],
    });
  if (url.hostname === "analyticsdata.googleapis.com") {
    reports.push(url.pathname);
    const row = (source: string, medium: string, sessions: number, keyEvents: number) => ({
      dimensionValues: [{ value: yesterday }, { value: source }, { value: medium }],
      metricValues: [{ value: String(sessions) }, { value: String(keyEvents) }],
    });
    return json(200, {
      rows: [
        row("chatgpt.com", "referral", 120, 6),
        row("chatgpt.com", "cpc", 30, 3),
        row("perplexity.ai", "referral", 20, 1),
        row("google", "organic", 900, 12),
        row("(direct)", "(none)", 300, 4),
      ],
    });
  }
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

async function connectAnalytics() {
  const { url, state } = await beginGoogleInstall(org.ctx, brandId, {
    orgSlug: org.ctx.organizationSlug,
    redirectUri: REDIRECT,
    product: "analytics",
  });
  expect(new URL(url).searchParams.get("scope")).toBe(ANALYTICS_SCOPE);
  return completeGoogleInstall(org.ctx, google, queue, new URLSearchParams({ state: state.nonce, code: "c" }), state);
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
  granted = [ANALYTICS_SCOPE];
  reports = [];
  setCmsHttpOverride(google);
  queue = recordingQueue();
  org = await createTenant("GA4 Org");
  brandId = (await createBrand(org.ctx, { name: "Snitch", domain: "snitch.com" })).id;
});
afterEach(() => setCmsHttpOverride(undefined));

describe("GA4 import (A13)", () => {
  it("imports AI sessions by assistant and shows them next to tracked visits", async () => {
    const key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "snitch.com" })).publicKey;
    await recordTrackingEvent(
      { k: key, a: "visitor-aaaa1", t: "pageview", u: "https://snitch.com/", r: "https://chatgpt.com/" },
      { origin: "https://snitch.com", now: new Date(Date.now() - 86_400_000) },
    );
    const connection = await connectAnalytics();
    expect(connection.ga4Property).toBe("properties/111");
    const [sync] = await drain();
    expect(sync).toMatchObject({ status: "succeeded", output: { rows: 5, aiSessions: 170 } });
    expect(reports).toEqual(["/v1beta/properties/111:runReport"]);

    const data = await getGa4Comparison(org.ctx, brandId);
    expect(data.totals).toMatchObject({ sessions: 1370, aiSessions: 170 });
    expect(data.assistants).toEqual([
      { assistant: "ChatGPT", ga4Sessions: 120, ga4KeyEvents: 6, trackedVisits: 1 },
      { assistant: "ChatGPT Ads", ga4Sessions: 30, ga4KeyEvents: 3, trackedVisits: 0 },
      { assistant: "Perplexity", ga4Sessions: 20, ga4KeyEvents: 1, trackedVisits: 0 },
    ]);

    await selectGa4Property(org.ctx, queue, brandId, "properties/222");
    await drain();
    expect(reports.at(-1)).toBe("/v1beta/properties/222:runReport");
    await expect(selectGa4Property(org.ctx, queue, brandId, "properties/999")).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("keeps Search Console when GA4 is added, and needs analytics consent", async () => {
    granted = [SEARCH_CONSOLE_SCOPE];
    await expect(connectAnalytics()).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    // Incremental consent: the new token covers both products, and both properties are set.
    granted = [SEARCH_CONSOLE_SCOPE, ANALYTICS_SCOPE];
    expect(await connectAnalytics()).toMatchObject({
      searchConsoleSite: "sc-domain:snitch.com",
      ga4Property: "properties/111",
    });
    expect(queue.sent).toHaveLength(2);
    queue.sent.splice(0);
    await requestGoogleSync(org.ctx, queue, brandId, "analytics");
    await requestGoogleSync(org.ctx, queue, brandId, "search");
    expect(queue.sent).toHaveLength(2);
    const viewer = { ...org.ctx, role: "viewer" as const };
    await expect(getGa4Comparison(viewer, brandId)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
