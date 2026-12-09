import { describe, expect, it } from "vitest";
import { wooDate, wooOrderSource, wooOrderState, type WooOrder } from "./woocommerce";

const base: WooOrder = {
  id: 1,
  status: "completed",
  currency: "USD",
  total: "10.00",
  date_created_gmt: "2026-12-01T10:00:00",
  meta_data: [],
};
const meta = (entries: Record<string, string>) =>
  Object.entries(entries).map(([k, value]) => ({ key: `_wc_order_attribution_${k}`, value }));

describe("WooCommerce orders (ORD-02)", () => {
  it("classifies the attributed session with the shared channel rules", () => {
    const ai = wooOrderSource(
      {
        ...base,
        meta_data: meta({
          source_type: "referral",
          session_entry: "https://shop.example/p?x=1",
          referrer: "https://www.perplexity.ai/",
        }),
      },
      ["shop.example"],
    );
    expect(ai).toMatchObject({ channel: "ai", aiEngine: "Perplexity", landingPath: "/p", journeyKnown: true });

    const ad = wooOrderSource(
      {
        ...base,
        meta_data: meta({
          source_type: "utm",
          session_entry: "https://shop.example/?utm_source=chatgpt.com&utm_medium=cpc",
          referrer: "https://chatgpt.com/",
        }),
      },
      ["shop.example"],
    );
    expect(ad.aiEngine).toBe("ChatGPT Ads");
  });

  it("treats admin and unattributed orders as not tracked", () => {
    expect(
      wooOrderSource({ ...base, meta_data: meta({ source_type: "admin", session_entry: "https://shop.example/" }) }, [])
        .journeyKnown,
    ).toBe(false);
    expect(wooOrderSource(base, ["shop.example"])).toMatchObject({ channel: "unknown", journeyKnown: false });
  });

  it("maps statuses and zone-less GMT dates", () => {
    expect(
      ["processing", "completed", "on-hold", "refunded", "cancelled", "pending", "failed", "checkout-draft"].map(
        wooOrderState,
      ),
    ).toEqual(["counted", "counted", "counted", "cancelled", "cancelled", "skip", "skip", "skip"]);
    expect(wooDate("2026-12-01T10:00:00").toISOString()).toBe("2026-12-01T10:00:00.000Z");
    expect(wooDate("2026-12-01T10:00:00+05:30").toISOString()).toBe("2026-12-01T04:30:00.000Z");
  });
});
