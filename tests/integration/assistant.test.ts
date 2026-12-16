import { getOwnerDb, resetDatabase, seedMembership, seedUser } from "@statwide/db/testing";
import { FixtureSalesAssistant, setSalesAssistantOverride, type SalesAssistantRequest } from "@statwide/answer-engines";
import {
  askAssistant,
  getAssistantConfig,
  getAssistantOverview,
  updateAssistantSettings,
} from "@statwide/domain/assistant";
import { createBrand } from "@statwide/domain/brands";
import { setEmailTransportOverride } from "@statwide/domain/email";
import { recordLead } from "@statwide/domain/leads";
import { createTrackingSite } from "@statwide/domain/revenue";
import { resolveTenantById } from "@statwide/tenancy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTenant, type TenantFixture } from "../setup/fixtures";

const ORIGIN = "https://www.acme.com";
let org: TenantFixture;
let brandId: string;
let key: string;
let requests: SalesAssistantRequest[];
let next: { reply: string; cites: string[]; offerContact: boolean };

const ask = (q: string, c?: string, origin: string | null = ORIGIN) =>
  askAssistant({ k: key, a: "visitor-chat-0001", u: `${ORIGIN}/pricing`, q, ...(c ? { c } : {}) }, { origin });

beforeEach(async () => {
  await resetDatabase();
  requests = [];
  next = { reply: "Acme exports to CSV.", cites: ["C1"], offerContact: false };
  setSalesAssistantOverride(
    new FixtureSalesAssistant((request) => {
      requests.push(request);
      return next;
    }),
  );
  setEmailTransportOverride(() => Promise.resolve());
  org = await createTenant("Assistant Org");
  brandId = (await createBrand(org.ctx, { name: "Acme", domain: "acme.com" })).id;
  key = (await createTrackingSite(org.ctx, brandId, { allowedHosts: "acme.com" })).publicKey;
  await getOwnerDb().brandClaim.createMany({
    data: [
      { organizationId: org.organizationId, brandId, type: "feature", text: "Exports reports to CSV" },
      { organizationId: org.organizationId, brandId, type: "pricing", text: "The Team plan costs $49 per month" },
    ],
  });
});
afterEach(() => {
  setSalesAssistantOverride(undefined);
  setEmailTransportOverride(undefined);
});

describe("website assistant (LEAD-05)", () => {
  it("is off until an admin enables it, and only admins can", async () => {
    expect(await getAssistantConfig({ k: key, u: `${ORIGIN}/` }, ORIGIN)).toMatchObject({ enabled: false });
    await expect(ask("Hi")).rejects.toMatchObject({ code: "FORBIDDEN" });
    const m = await seedUser("Member");
    await seedMembership(org.organizationId, m.id, "member");
    const member = await resolveTenantById(m.id, org.organizationId);
    await expect(updateAssistantSettings(member, brandId, { enabled: true })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await updateAssistantSettings(org.ctx, brandId, { enabled: true, greeting: "Hello from {brand}" });
    expect(await getAssistantConfig({ k: key, u: `${ORIGIN}/` }, ORIGIN)).toEqual({
      enabled: true,
      brandName: "Acme",
      greeting: "Hello from Acme",
      bookingUrl: null,
    });
    await expect(getAssistantConfig({ k: key, u: "https://evil.test/" }, null)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("answers from verified facts, keeps history server-side and meters each reply", async () => {
    await updateAssistantSettings(org.ctx, brandId, { enabled: true });
    const first = await ask("Can I export data?");
    expect(first).toMatchObject({ reply: "Acme exports to CSV.", offerContact: false });
    expect(requests[0]?.evidence.map((e) => e.id)).toEqual(["C1", "C2"]);

    next = { reply: "The Team plan costs $49 per month.", cites: ["C2"], offerContact: false };
    await ask("Price?", first.conversationId);
    // The history the model sees comes from the database, not the browser.
    expect(requests[1]?.history).toEqual([
      { role: "visitor", text: "Can I export data?" },
      { role: "assistant", text: "Acme exports to CSV." },
    ]);
    expect(await getOwnerDb().usageEvent.count({ where: { meter: "answer_engine.call" } })).toBe(2);

    // Another site's conversation id is not continued; a new conversation starts.
    const other = await ask("Hi", "00000000-0000-7000-8000-000000000999");
    expect(other.conversationId).not.toBe(first.conversationId);
  });

  it("offers the https booking link only when handing off to sales (CNV-02)", async () => {
    await expect(
      updateAssistantSettings(org.ctx, brandId, { enabled: true, bookingUrl: "http://calendly.com/acme" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await updateAssistantSettings(org.ctx, brandId, { enabled: true, bookingUrl: "https://calendly.com/acme/demo" });
    expect(await getAssistantConfig({ k: key, u: `${ORIGIN}/` }, ORIGIN)).toMatchObject({
      bookingUrl: "https://calendly.com/acme/demo",
    });
    expect(await ask("Can I export data?")).toMatchObject({ offerContact: false, bookingUrl: null });
    next = { reply: "I can connect you with the team.", cites: [], offerContact: true };
    expect(await ask("Can I get a demo?")).toMatchObject({
      offerContact: true,
      bookingUrl: "https://calendly.com/acme/demo",
    });
    await updateAssistantSettings(org.ctx, brandId, { enabled: true, bookingUrl: "" });
    expect(await ask("Demo please")).toMatchObject({ offerContact: true, bookingUrl: null });
  });

  it("blocks invented numbers and links, and falls back without budget", async () => {
    await updateAssistantSettings(org.ctx, brandId, { enabled: true });
    next = { reply: "We guarantee 99% uptime, see https://evil.test", cites: ["C9"], offerContact: false };
    const invented = await ask("Uptime?");
    expect(invented).toMatchObject({ offerContact: true });
    expect(invented.reply).toMatch(/don't have verified information/);

    next = { reply: "Yes, see www.evil.test for CSV export.", cites: ["C1", "C7"], offerContact: false };
    expect((await ask("CSV?")).reply).toBe("Yes, see for CSV export.");

    await getOwnerDb().entitlement.create({
      data: { organizationId: org.organizationId, key: "answer_engine.calls.monthly", limitValue: 2 },
    });
    const calls = requests.length;
    const blocked = await ask("Anything else?");
    expect(blocked.offerContact).toBe(true);
    expect(requests).toHaveLength(calls); // the model was not called
  });

  it("links a lead left in the chat to its conversation, and stays inside the organization", async () => {
    await updateAssistantSettings(org.ctx, brandId, { enabled: true });
    next = { reply: "The team can help with a demo.", cites: [], offerContact: true };
    const chat = await ask("Can I get a demo?");
    await recordLead(
      {
        k: key,
        u: `${ORIGIN}/pricing`,
        email: "chat@buyer.test",
        f: "AI assistant",
        fields: { assistant_conversation: chat.conversationId },
      },
      { origin: ORIGIN },
    );
    const overview = await getAssistantOverview(org.ctx, brandId);
    expect(overview.evidenceCount).toBe(2);
    expect(overview.conversations[0]).toMatchObject({ messageCount: 2, lead: { email: "chat@buyer.test" } });

    const other = await createTenant("Other Org");
    await expect(getAssistantOverview(other.ctx, brandId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("e-commerce chat (C2.5)", () => {
  async function seedCatalog() {
    const db = getOwnerDb();
    const connection = await db.cmsConnection.create({
      data: {
        organizationId: org.organizationId,
        brandId,
        kind: "shopify",
        siteUrl: "https://acme.myshopify.com",
        username: "acme",
      },
    });
    const base = {
      organizationId: org.organizationId,
      brandId,
      connectionId: connection.id,
      status: "active",
      currency: "USD",
      syncedAt: new Date(),
    };
    await db.catalogProduct.createMany({
      data: [
        {
          ...base,
          externalId: "p1",
          title: "Linen Shirt",
          handle: "linen",
          url: "https://www.acme.com/products/linen",
          priceMin: "39.00",
          priceMax: "39.00",
          cartVariantId: "111",
          description: "White summer linen.",
        },
        {
          ...base,
          externalId: "p2",
          title: "Wool Shirt",
          handle: "wool",
          url: "https://www.acme.com/products/wool",
          priceMin: "59.00",
          priceMax: "59.00",
          cartVariantId: "222",
          available: false,
        },
        {
          ...base,
          externalId: "p3",
          title: "Secret Shirt",
          handle: "secret",
          url: "https://www.acme.com/products/secret",
          status: "draft",
          cartVariantId: "333",
        },
      ],
    });
  }

  it("suggests matching products with cart links and lets the reply quote their prices", async () => {
    await updateAssistantSettings(org.ctx, brandId, { enabled: true });
    await seedCatalog();
    next = { reply: "The Linen Shirt costs USD 39.00.", cites: ["P1"], offerContact: false };
    const answer = await ask("Do you sell a linen shirt?");
    expect(answer.reply).toBe("The Linen Shirt costs USD 39.00.");
    expect(answer.products).toEqual([
      expect.objectContaining({ title: "Linen Shirt", price: "USD 39.00", cartUrl: "https://www.acme.com/cart/111:1" }),
      expect.objectContaining({ title: "Wool Shirt", cartUrl: null }),
    ]);
    expect(requests.at(-1)!.evidence.map((e) => e.id)).toEqual(expect.arrayContaining(["P1", "P2"]));

    // Without a model the products are still shown, instead of the hand-off message.
    setSalesAssistantOverride(null);
    const fallback = await ask("any wool shirt?", answer.conversationId);
    expect(fallback.offerContact).toBe(false);
    // "wool" and "shirt" both match the Wool Shirt's title; the Linen Shirt only on "shirt".
    expect(fallback.products.map((p) => p.title)).toEqual(["Wool Shirt", "Linen Shirt"]);
    expect((await ask("Do you deliver to Mars?", answer.conversationId)).products).toEqual([]);
  });
});
