import type { Tx } from "@statwide/db";
import { isWooOrdersOn } from "../orders/woo-sync.job";
import { CHANNEL_RULES_VERSION } from "./channel";

type Session = {
  id: string;
  channel: string;
  aiEngine: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  referrerHost: string | null;
  landingPath: string;
};

/**
 * True when the brand already gets orders from a connected store (Shopify, or WooCommerce with
 * order sync on). Those orders are authoritative, so purchases reported by the page are then
 * counted as conversions only and never double-count revenue.
 */
export async function hasStoreOrders(tx: Tx, brandId: string): Promise<boolean> {
  const connections = await tx.cmsConnection.findMany({
    where: { brandId, kind: { in: ["shopify", "wordpress"] }, secret: { not: null } },
    select: { kind: true, config: true },
  });
  return connections.some((c) => c.kind === "shopify" || isWooOrdersOn(c.config));
}

/**
 * C1.7: records a purchase reported by the page as an order of the tracking site, attributed to
 * the visit it happened in (last touch) and the visitor's first visit. An order id is recorded
 * once: a repeated or replayed event never changes its value. These orders are labelled
 * "reported by your website": the page, not a store, vouches for them.
 */
export async function recordTrackerPurchase(
  tx: Tx,
  input: {
    organizationId: string;
    brandId: string;
    siteId: string;
    visitorId: string;
    session: Session;
    orderId: string;
    value: number;
    currency: string;
    now: Date;
  },
): Promise<"recorded" | "duplicate" | "store_connected"> {
  if (await hasStoreOrders(tx, input.brandId)) return "store_connected";
  const first = await tx.trackedSession.findFirst({
    where: { visitorId: input.visitorId },
    orderBy: { startedAt: "asc" },
    select: { channel: true, aiEngine: true },
  });
  const created = await tx.storeOrder.createMany({
    data: [
      {
        organizationId: input.organizationId,
        brandId: input.brandId,
        siteId: input.siteId,
        source: "tracker",
        externalId: input.orderId,
        name: `#${input.orderId}`,
        orderedAt: input.now,
        currency: input.currency,
        totalMicros: BigInt(Math.round(input.value * 1_000_000)),
        channel: input.session.channel,
        aiEngine: input.session.aiEngine,
        firstChannel: first?.channel ?? input.session.channel,
        firstAiEngine: first?.aiEngine ?? input.session.aiEngine,
        utmSource: input.session.utmSource,
        utmMedium: input.session.utmMedium,
        utmCampaign: input.session.utmCampaign,
        referrerHost: input.session.referrerHost,
        landingPath: input.session.landingPath,
        journeyKnown: true,
        rulesVersion: CHANNEL_RULES_VERSION,
        syncedAt: input.now,
      },
    ],
    skipDuplicates: true,
  });
  return created.count > 0 ? "recorded" : "duplicate";
}
