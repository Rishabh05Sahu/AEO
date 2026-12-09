import { randomBytes, randomUUID } from "node:crypto";
import { withScheduler, withTenant } from "@statwide/db";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { requestHash, withIdempotency } from "@statwide/domain/api-keys";
import { createBrand } from "@statwide/domain/brands";
import { setCmsHttpOverride, type CmsHttp } from "@statwide/domain/content";
import { JOB_REGISTRATIONS } from "@statwide/domain/jobs";
import { notifyMembers, updateMyAlertPreferences } from "@statwide/domain/notifications";
import {
  createWebhookEndpoint,
  dispatchDueDeliveries,
  listWebhookEndpoints,
  sendTestWebhook,
  setWebhookActive,
  verifySignature,
} from "@statwide/domain/webhooks";
import { executeDelivery } from "@statwide/jobs";
import { resolveTenantById, type TenantContext } from "@statwide/tenancy";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";
import { recordingQueue, type RecordingQueue } from "../setup/recording-queue";

let a: TenantFixture;
let b: TenantFixture;
let brandA: string;
let queue: RecordingQueue;
let received: { url: string; headers: Record<string, string>; body: string }[];
let reply: number;

const URL_A = "https://hooks.acme.example/agp";
const ids = new Map<string, string>();
/** Notification source ids are UUIDs; tests refer to them by short names. */
const sid = (name: string) => ids.get(name) ?? (ids.set(name, randomUUID()), ids.get(name)!);
const deliver = async () => {
  const registration = JOB_REGISTRATIONS.find((r) => r.definition.name === "webhooks.deliver")!;
  for (const envelope of queue.sent.splice(0))
    await executeDelivery(registration, envelope, { retryCount: 0, retryLimit: 0 });
};
const event = (sourceId: string, kind = "visibility.brand_lost") => ({
  kind,
  title: "Acme dropped out of an answer",
  body: "ChatGPT no longer mentions Acme for “best analytics tools”.",
  link: `brands/${brandA}/answers/x`,
  sourceId,
});
const emit = (org: string, e: ReturnType<typeof event>, brandId: string | null = brandA) =>
  withTenant(org, (tx) => notifyMembers(tx, org, e, { brandId }));

beforeAll(() => {
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});
afterAll(() => delete process.env.SECRETS_ENCRYPTION_KEY);

beforeEach(async () => {
  await resetDatabase();
  received = [];
  reply = 200;
  const http: CmsHttp = (request) => {
    received.push({ url: request.url, headers: request.headers, body: request.body ?? "" });
    return Promise.resolve({ status: reply, body: "" });
  };
  setCmsHttpOverride(http);
  queue = recordingQueue();
  a = await createTenant("Org A");
  b = await createTenant("Org B");
  brandA = (await createBrand(a.ctx, { name: "Acme", domain: "acme.com" })).id;
});
afterEach(() => setCmsHttpOverride(undefined));

describe("webhooks (Phase 14)", () => {
  it("sends signed events for subscribed alerts, written in the same transaction", async () => {
    await expect(
      createWebhookEndpoint(a.ctx, { url: "http://hooks.acme.example/agp", events: ["opportunity.new"] }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    const { secret, id } = await createWebhookEndpoint(a.ctx, { url: URL_A, events: ["visibility.brand_lost"] });
    expect(secret).toMatch(/^whsec_/);
    expect(JSON.stringify(await getOwnerDb().webhookEndpoint.findMany())).not.toContain(secret);
    await createWebhookEndpoint(b.ctx, { url: "https://hooks.beta.example/agp", events: ["visibility.brand_lost"] });

    // Sent even when no member wants the in-app alert; not sent for unsubscribed types.
    await updateMyAlertPreferences(a.ctx, { disabledKinds: ["visibility.brand_lost"], mutedBrandIds: [] });
    await emit(a.organizationId, event(sid("s1")));
    await emit(a.organizationId, event(sid("s2"), "opportunity.new"));
    // A rolled-back transaction leaves no event behind.
    await expect(
      withTenant(a.organizationId, async (tx) => {
        await notifyMembers(tx, a.organizationId, event(sid("s3")), { brandId: brandA });
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");

    expect(await dispatchDueDeliveries(queue)).toEqual({ queued: 1 });
    await deliver();
    expect(received).toHaveLength(1);
    const [request] = received;
    expect(request!.url).toBe(URL_A);
    expect(verifySignature(secret, request!.body, request!.headers["agp-signature"]!)).toBe(true);
    const payload = JSON.parse(request!.body) as {
      id: string;
      type: string;
      organizationId: string;
      brandId: string;
      data: { url: string; sourceId: string };
    };
    expect(payload).toMatchObject({
      type: "visibility.brand_lost",
      organizationId: a.organizationId,
      brandId: brandA,
      data: { sourceId: sid("s1") },
    });
    expect(payload.data.url).toMatch(new RegExp(`/o/[a-z0-9-]+/brands/${brandA}/answers/x$`));
    expect(request!.headers["agp-event-id"]).toBe(payload.id);

    const [endpoint] = await listWebhookEndpoints(a.ctx);
    expect(endpoint).toMatchObject({
      id,
      failureCount: 0,
      deliveries: [{ status: "succeeded", attempts: 1, lastStatusCode: 200 }],
    });
    expect(await listWebhookEndpoints(b.ctx)).toMatchObject([{ deliveries: [] }]);
  });

  it("posts alerts to a Slack incoming webhook as a Slack message (A12)", async () => {
    await expect(
      createWebhookEndpoint(a.ctx, { url: URL_A, events: ["visibility.brand_lost"], format: "slack" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    const SLACK = "https://hooks.slack.com/services/T000/B000/abc";
    await createWebhookEndpoint(a.ctx, { url: SLACK, events: ["visibility.brand_lost"], format: "slack" });
    await emit(a.organizationId, event(sid("slack1")));
    expect(await dispatchDueDeliveries(queue)).toEqual({ queued: 1 });
    await deliver();
    expect(received).toHaveLength(1);
    expect(received[0]!.url).toBe(SLACK);
    const message = JSON.parse(received[0]!.body) as { text: string };
    expect(Object.keys(message)).toEqual(["text"]);
    expect(message.text).toContain("*Acme dropped out of an answer*");
    expect(message.text).toContain("ChatGPT no longer mentions Acme");
    expect(message.text).toMatch(
      /<https?:\/\/[^|]+\|Open in Statwide>$|ChatGPT no longer mentions Acme for “best analytics tools”\.$/,
    );
  });

  it("retries failures on a backoff schedule, then gives up; switches off a failing endpoint", async () => {
    await createWebhookEndpoint(a.ctx, { url: URL_A, events: ["visibility.brand_lost"] });
    reply = 500;
    await emit(a.organizationId, event(sid("s1")));
    await dispatchDueDeliveries(queue);
    await deliver();
    let row = await getOwnerDb().webhookDelivery.findFirstOrThrow();
    expect(row).toMatchObject({ status: "pending", attempts: 1, lastStatusCode: 500 });
    expect(row.nextAttemptAt.getTime() - Date.now()).toBeGreaterThan(50_000);
    expect(await dispatchDueDeliveries(queue)).toEqual({ queued: 0 }); // not due yet

    for (let attempt = 2; attempt <= 8; attempt++) {
      await dispatchDueDeliveries(queue, new Date(Date.now() + 3 * 86_400_000));
      await deliver();
    }
    row = await getOwnerDb().webhookDelivery.findFirstOrThrow();
    expect(row).toMatchObject({ status: "failed", attempts: 8 });
    expect(await dispatchDueDeliveries(queue, new Date(Date.now() + 9 * 86_400_000))).toEqual({ queued: 0 });

    await getOwnerDb().webhookEndpoint.updateMany({ data: { failureCount: 49 } });
    await emit(a.organizationId, event(sid("s2")));
    await dispatchDueDeliveries(queue);
    await deliver();
    expect(await getOwnerDb().webhookEndpoint.findFirstOrThrow()).toMatchObject({ active: false, failureCount: 50 });
    // A paused endpoint receives nothing new.
    await emit(a.organizationId, event(sid("s3")));
    expect(
      await getOwnerDb().webhookDelivery.count({
        where: { payload: { path: ["data", "sourceId"], equals: sid("s3") } },
      }),
    ).toBe(0);
  });

  it("sends test events on request and keeps management to admins", async () => {
    const m = await seedUser("Member");
    await seedMembership(a.organizationId, m.id, "member");
    const member: TenantContext = await resolveTenantById(m.id, a.organizationId);
    await expect(createWebhookEndpoint(member, { url: URL_A, events: ["opportunity.new"] })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    const { id } = await createWebhookEndpoint(a.ctx, { url: URL_A, events: ["opportunity.new"] });
    await sendTestWebhook(a.ctx, queue, id);
    await deliver();
    expect(received.map((r) => r.headers["agp-event-type"])).toEqual(["webhook.test"]);
    await setWebhookActive(a.ctx, id, false);
    await expect(sendTestWebhook(a.ctx, queue, id)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(sendTestWebhook(b.ctx, queue, id)).rejects.toMatchObject({ code: "NOT_FOUND" });

    // The dispatcher's scheduler context sees deliveries, never endpoints (or their secrets).
    await withScheduler(async (tx) => {
      expect(await tx.webhookEndpoint.count()).toBe(0);
      expect(await tx.webhookDelivery.count()).toBe(1);
    });
  });
});

describe("idempotency keys (Phase 14)", () => {
  it("runs once per key, replays the response, and rejects reuse with a different request", async () => {
    let runs = 0;
    const execute = async () => ({ status: 201, body: { data: { n: ++runs } } });
    const hash = requestHash("POST", "/api/v1/x", '{"a":1}');
    expect(await withIdempotency(a.ctx, "key-1", hash, execute)).toEqual({
      status: 201,
      body: { data: { n: 1 } },
      replayed: false,
    });
    expect(await withIdempotency(a.ctx, "key-1", hash, execute)).toEqual({
      status: 201,
      body: { data: { n: 1 } },
      replayed: true,
    });
    await expect(
      withIdempotency(a.ctx, "key-1", requestHash("POST", "/api/v1/x", '{"a":2}'), execute),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    // Another organization's identical key is independent; after 24 hours the key runs again.
    expect((await withIdempotency(b.ctx, "key-1", hash, execute)).replayed).toBe(false);
    expect((await withIdempotency(a.ctx, "key-1", hash, execute, new Date(Date.now() + 25 * 3_600_000))).replayed).toBe(
      false,
    );
    expect(runs).toBe(3);
  });

  it("does not run a concurrent duplicate, and lets a failed request be retried", async () => {
    let release!: () => void;
    const slow = () =>
      new Promise<{ status: number; body: unknown }>(
        (done) => (release = () => done({ status: 202, body: { data: {} } })),
      );
    const hash = requestHash("POST", "/api/v1/runs", "");
    const first = withIdempotency(a.ctx, "key-2", hash, slow);
    await new Promise((r) => setTimeout(r, 200));
    await expect(withIdempotency(a.ctx, "key-2", hash, slow)).rejects.toMatchObject({ code: "CONFLICT" });
    release();
    expect((await first).replayed).toBe(false);

    await expect(withIdempotency(a.ctx, "key-3", hash, () => Promise.reject(new Error("boom")))).rejects.toThrow(
      "boom",
    );
    expect((await withIdempotency(a.ctx, "key-3", hash, async () => ({ status: 202, body: {} }))).replayed).toBe(false);
  });
});
