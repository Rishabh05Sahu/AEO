import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import { withTrackingKey } from "@acknowleg/db";
import { createBrand } from "@acknowleg/domain/brands";
import { JOB_REGISTRATIONS } from "@acknowleg/domain/jobs";
import {
  createTrackingSite,
  getRevenue,
  importContacts,
  importDeals,
  recordTrackingEvent,
  requestAttribution,
  updateTrackingSite,
} from "@acknowleg/domain/revenue";
import { executeDelivery } from "@acknowleg/jobs";
import { resolveTenantById, type TenantContext } from "@acknowleg/tenancy";
import { beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

let org: TenantFixture;
let member: TenantContext;
let viewer: TenantContext;
let brandId: string;
let key: string;

const DAY = 86_400_000;
const NOW = Date.now();
const ago = (days: number, minutes = 0) => new Date(NOW - days * DAY + minutes * 60_000);
const iso = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");
const ORIGIN = "https://www.acme.com";

function event(
  anon: string,
  t: "pageview" | "identify" | "conversion",
  extra: { u?: string; r?: string | null; e?: string } = {},
) {
  return {
    k: key,
    a: anon,
    t,
    u: extra.u ?? "https://www.acme.com/",
    r: extra.r ?? null,
    ...(extra.e ? { e: extra.e } : {}),
  };
}
const send = (body: object, now: Date, queue?: RecordingQueue, origin: string | null = ORIGIN) =>
  recordTrackingEvent(body, { origin, now, queue });

async function drain(queue: RecordingQueue) {
  for (const envelope of queue.sent.splice(0)) {
    const { jobName } = await getOwnerDb().jobRun.findUniqueOrThrow({ where: { id: envelope.jobRunId } });
    const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === jobName)!;
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 });
  }
}

beforeEach(async () => {
  await resetDatabase();
  org = await createTenant("Revenue Org");
  const m = await seedUser("Marketer");
  await seedMembership(org.organizationId, m.id, "member");
  member = await resolveTenantById(m.id, org.organizationId);
  const v = await seedUser("Viewer");
  await seedMembership(org.organizationId, v.id, "viewer");
  viewer = await resolveTenantById(v.id, org.organizationId);
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" })).publicKey;
});

describe("revenue attribution (Phase 12)", () => {
  it("tracks visits into classified sessions and only accepts the site's own pages", async () => {
    await send(
      event("visitor-0001", "pageview", { u: "https://www.acme.com/pricing?x=1", r: "https://chatgpt.com/" }),
      ago(1),
    );
    await send(
      event("visitor-0001", "pageview", { u: "https://www.acme.com/signup", r: "https://www.acme.com/pricing" }),
      ago(1, 5),
    );
    await send(event("visitor-0001", "conversion", { u: "https://www.acme.com/signup" }), ago(1, 6));
    // A different source inside 30 minutes starts a new visit; a gap of more than 30 minutes does too.
    await send(event("visitor-0001", "pageview", { r: "https://www.google.com/" }), ago(1, 10));
    await send(event("visitor-0001", "pageview", { u: "https://www.acme.com/blog" }), ago(1, 60));
    const sessions = await getOwnerDb().trackedSession.findMany({ orderBy: { startedAt: "asc" } });
    expect(sessions.map((s) => [s.channel, s.aiEngine, s.landingPath, s.pageviews, s.conversions])).toEqual([
      ["ai", "ChatGPT", "/pricing", 2, 1],
      ["search", null, "/", 1, 0],
      ["direct", null, "/blog", 1, 0],
    ]);

    await expect(send(event("visitor-0002", "pageview", { u: "https://evil.example/" }), ago(0))).rejects.toMatchObject(
      { code: "FORBIDDEN" },
    );
    await expect(
      send(event("visitor-0002", "pageview"), ago(0), undefined, "https://evil.example"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      send({ ...event("visitor-0002", "pageview"), k: "agp_pk_AAAAAAAAAAAAAAAAAAAAAAAA" }, ago(0)),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(send({ ...event("visitor-0002", "pageview"), k: "bad key" }, ago(0))).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("joins tracked visits to CRM leads and labels revenue direct, assisted or influenced", async () => {
    const queue = recordingQueue();
    // Ann: arrives from ChatGPT and signs up in the same visit → direct.
    await send(event("ann-browser", "pageview", { u: "https://acme.com/pricing", r: "https://chatgpt.com/" }), ago(10));
    await send(event("ann-browser", "identify", { e: "Ann@Example.com" }), ago(10, 3));
    // Bob: researched via Perplexity, came back from Google to convert → assisted.
    await send(
      event("bob-browser1", "pageview", { u: "https://acme.com/compare", r: "https://www.perplexity.ai/" }),
      ago(20),
    );
    await send(event("bob-browser1", "pageview", { r: "https://www.google.com/" }), ago(5));
    await send(event("bob-browser1", "identify", { e: "bob@example.com" }), ago(5, 2));
    // Dee: only search → not attributed.
    await send(event("dee-browser1", "pageview", { r: "https://www.google.com/" }), ago(3));
    await send(event("dee-browser1", "identify", { e: "dee@example.com" }), ago(3, 1));

    const contacts = [
      "Email,Create Date,Lifecycle Stage,How did you hear about us?",
      `ann@example.com,${iso(ago(10, 5))},Customer,`,
      `bob@example.com,${iso(ago(5, 5))},Sales Qualified Lead,`,
      `cy@example.com,${iso(ago(2))},Lead,Asked ChatGPT`,
      `dee@example.com,${iso(ago(3, 5))},Lead,Google`,
    ].join("\n");
    await expect(importContacts(member, queue, brandId, { filename: "c.csv", text: contacts })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await importContacts(org.ctx, queue, brandId, { filename: "contacts.csv", text: contacts })).toMatchObject({
      contacts: 4,
    });
    const deals = [
      "Deal ID,Deal Name,Amount,Deal Stage,Create Date,Close Date,Associated Contact,Currency",
      `D1,Ann Pro,"12,000.00",Closed Won,${iso(ago(9))},${iso(ago(4))},Ann (ann@example.com),USD`,
      `D2,Bob Team,4500,Contract Sent,${iso(ago(4))},,bob@example.com,USD`,
      `D3,Cy EU,800,Closed Won,${iso(ago(1))},${iso(ago(1))},cy@example.com,EUR`,
    ].join("\n");
    expect(
      await importDeals(org.ctx, queue, brandId, { filename: "deals.csv", text: deals, defaultCurrency: "usd" }),
    ).toMatchObject({ deals: 3 });
    await drain(queue);

    const facts = await getOwnerDb().attributionFact.findMany({
      include: { contact: { select: { selfReported: true } } },
    });
    expect(facts.map((f) => f.class).sort()).toEqual(["assisted", "direct", "influenced"]);

    const revenue = await getRevenue(member, brandId, { days: 30 });
    const { byClass, all } = revenue.funnel!;
    expect(byClass.direct).toEqual({ leads: 1, qualified: 1, wonDeals: 1, pipeline: {}, revenue: { USD: "12000.00" } });
    expect(byClass.assisted).toMatchObject({ leads: 1, qualified: 1, pipeline: { USD: "4500.00" }, revenue: {} });
    expect(byClass.influenced).toMatchObject({ leads: 1, revenue: { EUR: "800.00" } });
    expect(all.leads).toBe(4);
    expect(revenue.tracking).toMatchObject({ aiVisitors: 2 });
    expect(revenue.tracking!.engines.map((e) => e.engine).sort()).toEqual(["ChatGPT", "Perplexity"]);
    expect(revenue.contribution).toContainEqual({
      kind: "page",
      key: "/pricing",
      direct: 1,
      assisted: 0,
      revenue: { USD: "12000.00" },
    });
    const ann = revenue.deals.find((d) => d.name === "Ann Pro")!;
    expect(ann.fact.class).toBe("direct");
    expect(ann.journey.map((j) => j.aiEngine)).toEqual(["ChatGPT"]);

    // A shorter lookback drops Bob's 20-day-old Perplexity visit on recalculation.
    await updateTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com", lookbackDays: 7 });
    const recalc = recordingQueue();
    await requestAttribution(org.ctx, recalc, brandId);
    await drain(recalc);
    expect((await getRevenue(member, brandId, { days: 30 })).funnel!.byClass.assisted.leads).toBe(0);

    // Raw emails are never stored anywhere.
    for (const table of ["revenue_contacts", "tracked_visitors", "audit_logs", "crm_imports"]) {
      const rows = await getOwnerDb().$queryRawUnsafe<unknown[]>(`SELECT * FROM ${table}`);
      expect(JSON.stringify(rows)).not.toMatch(/example\.com/i);
    }
  });

  it("recomputes when a known lead identifies later, and keeps viewers out", async () => {
    const queue = recordingQueue();
    await importContacts(org.ctx, queue, brandId, {
      filename: "c.csv",
      text: `Email,Create Date\nann@example.com,${iso(ago(1))}`,
    });
    queue.sent.length = 0;
    await send(event("late-browser", "pageview", { r: "https://claude.ai/" }), ago(1, -10));
    await send(event("late-browser", "identify", { e: "ann@example.com" }), new Date(), queue);
    expect(queue.sent).toHaveLength(1);
    await drain(queue);
    expect((await getOwnerDb().attributionFact.findFirstOrThrow()).aiEngine).toBe("Claude");

    await expect(getRevenue(viewer, brandId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createTrackingSite(member, brandId, { allowedHosts: "acme.com" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("limits the site-key context to that one site and keeps organizations apart", async () => {
    const other = await createTenant("Other Org");
    const otherBrand = await createBrand(other.ctx, { name: "Beta", domain: "beta.io" });
    const otherKey = (await createTrackingSite(other.ctx, otherBrand.id, { allowedHosts: "beta.io" })).publicKey;
    await send(event("visitor-a001", "pageview", { r: "https://chatgpt.com/" }), ago(1));
    await recordTrackingEvent(
      { ...event("visitor-b001", "pageview", { u: "https://beta.io/", r: "https://chatgpt.com/" }), k: otherKey },
      { origin: "https://beta.io", now: ago(1) },
    );
    // Acme's key cannot write on Beta's pages, and the key context sees only its own site.
    await expect(
      send({ ...event("visitor-x001", "pageview", { u: "https://beta.io/" }) }, ago(0), undefined, "https://beta.io"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await withTrackingKey(key, async (tx) => {
      expect(await tx.trackingSite.count()).toBe(1);
      expect(await tx.trackedSession.count()).toBe(0);
      expect(await tx.revenueContact.count()).toBe(0);
    });
    expect((await getRevenue(org.ctx, brandId)).tracking!.sessions).toBe(1);
    expect((await getRevenue(other.ctx, otherBrand.id)).tracking!.sessions).toBe(1);
    await expect(getRevenue(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
