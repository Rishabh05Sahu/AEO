import { withTenant } from "@acknowleg/db";
import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@acknowleg/db/testing";
import {
  ensurePaddlePrices,
  getBilling,
  handlePaddleEvent,
  openBillingPortal,
  startCheckout,
  syncBilling,
} from "@acknowleg/domain/billing";
import { setCmsHttpOverride } from "@acknowleg/domain/content";
import { getLimit } from "@acknowleg/domain/usage";
import { resolveTenantById } from "@acknowleg/tenancy";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fakePaddle } from "../setup/fake-paddle";
import { createTenant, type TenantFixture } from "../setup/fixtures";

const KEY = "pdl_sdbx_apikey_integration";
let paddle: ReturnType<typeof fakePaddle>;
let org: TenantFixture;
const EMAIL = "owner@acme.example";
const limit = (organizationId: string, key: "prompts.active" | "answer_engine.calls.monthly") =>
  withTenant(organizationId, (tx) => getLimit(tx, organizationId, key));
let n = 0;
const event = (type: string, data: unknown, id = `evt_${++n}`) => ({
  event_id: id,
  event_type: type,
  occurred_at: "2026-12-04T10:00:00Z",
  data,
});

beforeAll(() => {
  process.env.PADDLE_API_KEY = KEY;
  process.env.PADDLE_CLIENT_TOKEN = "test_clienttoken";
});
afterAll(() => {
  delete process.env.PADDLE_API_KEY;
  delete process.env.PADDLE_CLIENT_TOKEN;
});
beforeEach(async () => {
  await resetDatabase();
  paddle = fakePaddle(KEY);
  setCmsHttpOverride(paddle.http);
  org = await createTenant("Billing Org");
});
afterEach(() => setCmsHttpOverride(undefined));

describe("billing with Paddle (Phase 14)", () => {
  it("creates a checkout transaction tagged server-side and applies the plan from Paddle events", async () => {
    expect(await getBilling(org.ctx)).toMatchObject({
      configured: true,
      checkout: { clientToken: "test_clienttoken", sandbox: true },
      plan: "free",
      limits: { "prompts.active": 25 },
    });
    expect(await startCheckout(org.ctx, paddle.http, { plan: "starter", email: EMAIL })).toEqual({
      transactionId: "txn_1",
    });
    expect(paddle.transactions[0]).toEqual({
      items: [{ price_id: "pri_starter", quantity: 1 }],
      customer_id: paddle.customers[0]!.id,
      custom_data: { organizationId: org.organizationId },
    });
    const customerId = paddle.customers[0]!.id;

    const sub = paddle.subscription({ customerId, organizationId: org.organizationId, plan: "starter" });
    const created = event("subscription.created", sub);
    expect(await handlePaddleEvent(created)).toEqual({ status: "applied" });
    expect(await handlePaddleEvent(created)).toEqual({ status: "duplicate" });
    expect(await getBilling(org.ctx)).toMatchObject({
      plan: "starter",
      status: "active",
      hasSubscription: true,
      limits: { "prompts.active": 100 },
    });

    const growth = paddle.subscription({ customerId, organizationId: org.organizationId, plan: "growth" });
    await handlePaddleEvent(event("subscription.updated", growth));
    expect(await limit(org.organizationId, "answer_engine.calls.monthly")).toBe(15000);
    await handlePaddleEvent(event("subscription.past_due", { ...growth, status: "past_due" }));
    expect(await getBilling(org.ctx)).toMatchObject({ plan: "growth", status: "past_due" });
    await handlePaddleEvent(
      event("subscription.updated", {
        ...paddle.subscription({ customerId, organizationId: org.organizationId, plan: "growth", cancel: true }),
      }),
    );
    expect(await getBilling(org.ctx)).toMatchObject({ plan: "growth", cancelAtPeriodEnd: true });
    await handlePaddleEvent(
      event("subscription.canceled", { ...growth, status: "canceled", current_billing_period: null }),
    );
    expect(await getBilling(org.ctx)).toMatchObject({
      plan: "free",
      status: "canceled",
      limits: { "prompts.active": 25 },
    });
  });

  it("syncs on return, opens the portal, and shares one Paddle customer between an owner's organizations", async () => {
    await startCheckout(org.ctx, paddle.http, { plan: "growth", email: EMAIL });
    const second = await createTenant("Second Org");
    // Same owner email: Paddle answers 409 with the existing customer, which is reused.
    await startCheckout(second.ctx, paddle.http, { plan: "starter", email: EMAIL });
    expect(paddle.customers).toHaveLength(1);
    const customerId = paddle.customers[0]!.id;
    paddle.subscriptions.push(
      paddle.subscription({ customerId, organizationId: org.organizationId, plan: "growth", id: "sub_a" }),
    );
    paddle.subscriptions.push(
      paddle.subscription({ customerId, organizationId: second.organizationId, plan: "starter", id: "sub_b" }),
    );

    expect(await syncBilling(org.ctx, paddle.http)).toEqual({ plan: "growth" });
    expect(await syncBilling(second.ctx, paddle.http)).toEqual({ plan: "starter" });
    expect(await limit(org.organizationId, "prompts.active")).toBe(500);
    expect(await limit(second.organizationId, "prompts.active")).toBe(100);
    expect((await openBillingPortal(org.ctx, paddle.http)).url).toMatch(
      /^https:\/\/sandbox-customer-portal\.paddle\.com\//,
    );
    await expect(startCheckout(org.ctx, paddle.http, { plan: "starter", email: EMAIL })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("cannot move a plan onto another organization, and keeps billing to owners", async () => {
    const other = await createTenant("Other Org");
    await startCheckout(org.ctx, paddle.http, { plan: "starter", email: EMAIL });
    await startCheckout(other.ctx, paddle.http, { plan: "starter", email: "someone@beta.example" });
    // Our customer's subscription naming the other organization is ignored.
    const forged = paddle.subscription({
      customerId: paddle.customers[0]!.id,
      organizationId: other.organizationId,
      plan: "growth",
    });
    expect(await handlePaddleEvent(event("subscription.created", forged))).toEqual({
      status: "ignored",
      reason: "customer mismatch",
    });
    expect((await getBilling(other.ctx)).plan).toBe("free");
    expect(await handlePaddleEvent(event("transaction.completed", {}))).toMatchObject({ status: "ignored" });

    const admin = await seedUser("Admin");
    await seedMembership(org.organizationId, admin.id, "admin");
    const adminCtx = await resolveTenantById(admin.id, org.organizationId);
    await expect(getBilling(adminCtx)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(startCheckout(adminCtx, paddle.http, { plan: "growth", email: EMAIL })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await getOwnerDb().billingEvent.count()).toBe(0);
  });

  it("lets operator-set limits (Enterprise) win; Paddle events cannot change them", async () => {
    await startCheckout(org.ctx, paddle.http, { plan: "starter", email: EMAIL });
    await getOwnerDb().entitlement.create({
      data: { organizationId: org.organizationId, key: "prompts.active", limitValue: 2000 },
    });
    await getOwnerDb().billingAccount.updateMany({ data: { plan: "enterprise" } });
    const sub = paddle.subscription({
      customerId: paddle.customers[0]!.id,
      organizationId: org.organizationId,
      plan: "starter",
      status: "canceled",
    });
    await handlePaddleEvent(event("subscription.canceled", sub));
    expect((await getBilling(org.ctx)).plan).toBe("enterprise");
    expect(await limit(org.organizationId, "prompts.active")).toBe(2000);
    await expect(
      withTenant(org.organizationId, (tx) => tx.entitlement.updateMany({ data: { limitValue: 99999 } })),
    ).rejects.toThrow(/permission denied/);
  });

  it("creates the plans' products and prices once", async () => {
    paddle.prices.splice(0);
    const config = { apiKey: KEY, clientToken: null, webhookSecret: null, sandbox: true };
    const first = await ensurePaddlePrices(paddle.http, config);
    expect(first.map((r) => [r.plan, r.created])).toEqual([
      ["starter", true],
      ["growth", true],
    ]);
    expect(paddle.created).toEqual([
      "product:Acknowleg Starter:saas",
      "price:starter:9900:USD",
      "product:Acknowleg Growth:saas",
      "price:growth:39900:USD",
    ]);
    expect((await ensurePaddlePrices(paddle.http, config)).every((r) => !r.created)).toBe(true);
  });
});
