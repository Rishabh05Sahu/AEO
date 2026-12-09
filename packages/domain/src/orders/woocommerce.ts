import { z } from "zod";
import type { CmsHttp } from "../content/cms/cms-http";
import { orderSource, type OrderSource } from "./journey";

/**
 * ORD-02: WooCommerce orders over the REST API (wc/v3), with the WordPress connection's
 * application password. The source comes from WooCommerce's own order attribution (8.5+), the
 * `_wc_order_attribution_*` order meta: landing page, referrer and UTM values of the session that
 * placed the order.
 */
export class WooCommerceError extends Error {
  override readonly name = "WooCommerceError";
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export const WOO_PAGE_SIZE = 100;

const orderSchema = z.object({
  id: z.number().int(),
  number: z.string().optional(),
  status: z.string(),
  currency: z.string().min(3).max(3),
  total: z.string(),
  date_created_gmt: z.string(),
  meta_data: z.array(z.object({ key: z.string(), value: z.unknown() })).default([]),
});
export type WooOrder = z.infer<typeof orderSchema>;

/** Paid or fulfilled orders count; cancelled and refunded are kept but excluded; unpaid are skipped. */
const COUNTED = new Set(["processing", "completed", "on-hold"]);
const CANCELLED = new Set(["cancelled", "refunded"]);
export function wooOrderState(status: string): "counted" | "cancelled" | "skip" {
  return COUNTED.has(status) ? "counted" : CANCELLED.has(status) ? "cancelled" : "skip";
}

/** WooCommerce's *_gmt dates have no zone suffix. */
export const wooDate = (gmt: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(gmt) ? gmt : `${gmt}Z`);

export function wooOrderSource(order: WooOrder, storeHosts: string[]): OrderSource {
  const meta = new Map(order.meta_data.map((m) => [m.key, typeof m.value === "string" ? m.value : null]));
  const get = (k: string) => meta.get(`_wc_order_attribution_${k}`)?.trim() || null;
  const type = get("source_type");
  const entry = get("session_entry");
  // Orders created in the admin or without attribution have no visit to classify.
  if (!entry || type === "admin" || type === "unknown") return orderSource(null, storeHosts);
  return orderSource(
    {
      lastVisit: {
        landingPage: entry,
        referrerUrl: get("referrer"),
        utmParameters: { source: get("utm_source"), medium: get("utm_medium"), campaign: get("utm_campaign") },
      },
    },
    storeHosts,
  );
}

/** One page of orders created after `since`, oldest first. */
export async function wooOrdersPage(
  http: CmsHttp,
  site: { siteUrl: string; username: string; password: string },
  since: Date,
  page: number,
): Promise<WooOrder[]> {
  const url = new URL(`${site.siteUrl.replace(/\/$/, "")}/`);
  url.searchParams.set("rest_route", "/wc/v3/orders");
  url.searchParams.set("after", since.toISOString());
  url.searchParams.set("dates_are_gmt", "true");
  url.searchParams.set("orderby", "date");
  url.searchParams.set("order", "asc");
  url.searchParams.set("per_page", String(WOO_PAGE_SIZE));
  url.searchParams.set("page", String(page));
  const auth = Buffer.from(`${site.username}:${site.password}`).toString("base64");
  let response;
  try {
    response = await http({
      url: url.toString(),
      method: "GET",
      headers: { authorization: `Basic ${auth}`, accept: "application/json" },
    });
  } catch (error) {
    throw new WooCommerceError(`Could not reach ${site.siteUrl}: ${(error as Error).message}`, true);
  }
  let json: unknown = null;
  try {
    json = JSON.parse(response.body);
  } catch {
    // Reported below.
  }
  if (response.status === 404)
    throw new WooCommerceError("WooCommerce is not installed or its REST API is off on this site", false);
  if (response.status === 401 || response.status === 403)
    throw new WooCommerceError(
      "WooCommerce refused access: the connected WordPress user must be an Administrator or Shop manager",
      false,
    );
  if (response.status >= 400) throw new WooCommerceError(`WooCommerce returned HTTP ${response.status}`, true);
  const parsed = z.array(orderSchema).safeParse(json);
  if (!parsed.success) throw new WooCommerceError("WooCommerce returned an unexpected orders response", false);
  return parsed.data;
}
