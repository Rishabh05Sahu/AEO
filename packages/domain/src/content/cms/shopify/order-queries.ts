import { z } from "zod";
import type { ShopifyClient } from "./client";

const visit = z
  .object({
    landingPage: z.string().nullable().optional(),
    referrerUrl: z.string().nullable().optional(),
    utmParameters: z
      .object({
        source: z.string().nullable().optional(),
        medium: z.string().nullable().optional(),
        campaign: z.string().nullable().optional(),
      })
      .nullable()
      .optional(),
  })
  .nullable()
  .optional();

const ordersSchema = z.object({
  orders: z.object({
    pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
    nodes: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        createdAt: z.string(),
        cancelledAt: z.string().nullable().optional(),
        test: z.boolean().optional(),
        totalPriceSet: z.object({ shopMoney: z.object({ amount: z.string(), currencyCode: z.string() }) }),
        customerJourneySummary: z
          .object({ ready: z.boolean().optional(), firstVisit: visit, lastVisit: visit })
          .nullable()
          .optional(),
      }),
    ),
  }),
});
export type ShopifyOrderPage = z.output<typeof ordersSchema>;

const VISIT = "landingPage referrerUrl utmParameters { source medium campaign }";

/**
 * One page (100) of orders created since `since`, oldest first. Needs read_orders; without
 * read_all_orders Shopify returns only the last 60 days. No customer fields are requested.
 */
export function ordersPage(client: ShopifyClient, since: Date, after: string | null) {
  return client.query(
    `query Orders($after: String, $q: String) {
      orders(first: 100, after: $after, query: $q, sortKey: CREATED_AT) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id name createdAt cancelledAt test
          totalPriceSet { shopMoney { amount currencyCode } }
          customerJourneySummary { ready firstVisit { ${VISIT} } lastVisit { ${VISIT} } }
        }
      }
    }`,
    { after, q: `created_at:>=${since.toISOString().slice(0, 10)}` },
    ordersSchema,
  );
}
