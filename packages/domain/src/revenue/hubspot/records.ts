import { z } from "zod";
import { contactStage } from "../crm-parser";
import type { ContactWrite, DealWrite } from "../crm-writer";
import { identityHash, normalizeEmail } from "../identity";
import type { CrmRecords } from "../crm-oauth/records";
import { MAX_CRM_ROWS } from "../revenue.schema";
import type { HubSpotClient } from "./client";

const page = <T extends z.ZodType>(properties: T) =>
  z.object({
    results: z.array(
      z.object({
        id: z.string(),
        properties: properties,
        associations: z
          .object({ contacts: z.object({ results: z.array(z.object({ id: z.string() })) }).optional() })
          .optional(),
      }),
    ),
    paging: z.object({ next: z.object({ after: z.string() }).optional() }).optional(),
  });
const text = z.string().nullish();
const contactPage = page(z.object({ email: text, createdate: text, lifecyclestage: text, hs_analytics_source: text }));
const dealPage = page(
  z.object({
    dealname: text,
    amount: text,
    deal_currency_code: text,
    createdate: text,
    closedate: text,
    hs_is_closed_won: text,
    hs_is_closed: text,
  }),
);

async function* pages<I>(
  client: HubSpotClient,
  path: string,
  schema: z.ZodType<{ results: I[]; paging?: { next?: { after: string } } }>,
): AsyncGenerator<I[]> {
  let after: string | undefined;
  let fetched = 0;
  do {
    const result = await client.get(`${path}&limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`, schema);
    yield result.results;
    fetched += result.results.length;
    after = result.paging?.next?.after;
  } while (after && fetched < MAX_CRM_ROWS);
}

const when = (value: string | null | undefined) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

/**
 * REV-05/06 records from HubSpot: every contact (email, created, lifecycle stage, original source)
 * and every deal with its associated contact, up to 20,000 each.
 */
export async function hubspotRecords(client: HubSpotClient, salt: string): Promise<CrmRecords> {
  const currency = await client
    .get("/account-info/v3/details", z.object({ companyCurrency: z.string().regex(/^[A-Z]{3}$/) }))
    .then((d) => d.companyCurrency)
    .catch(() => "USD");
  const emails = new Map<string, string>();
  const contacts: ContactWrite[] = [];
  for await (const batch of pages(
    client,
    "/crm/v3/objects/contacts?properties=email,createdate,lifecyclestage,hs_analytics_source",
    contactPage,
  )) {
    for (const c of batch) {
      const email = c.properties.email ? normalizeEmail(c.properties.email) : null;
      const createdAt = when(c.properties.createdate);
      if (!email || !createdAt) continue;
      emails.set(c.id, email);
      contacts.push({
        hash: identityHash(salt, email)!,
        createdAt,
        stage: contactStage(c.properties.lifecyclestage ?? ""),
        selfReported:
          c.properties.hs_analytics_source === "AI_REFERRALS" ? "HubSpot original source: AI referrals" : null,
      });
    }
  }
  const deals: DealWrite[] = [];
  let unlinked = 0;
  const dealPath =
    "/crm/v3/objects/deals?properties=dealname,amount,deal_currency_code,createdate,closedate,hs_is_closed_won,hs_is_closed&associations=contacts";
  for await (const batch of pages(client, dealPath, dealPage)) {
    for (const d of batch) {
      const email = d.associations?.contacts?.results.map((a) => emails.get(a.id)).find(Boolean);
      const createdAt = when(d.properties.createdate);
      const amount = d.properties.amount && /^\d+(\.\d+)?$/.test(d.properties.amount) ? d.properties.amount : "0";
      if (!email || !createdAt) {
        unlinked += 1;
        continue;
      }
      const won = d.properties.hs_is_closed_won === "true";
      const closed = d.properties.hs_is_closed === "true";
      deals.push({
        hash: identityHash(salt, email)!,
        externalId: `hubspot:${d.id}`,
        name: (d.properties.dealname ?? `Deal ${d.id}`).slice(0, 200),
        status: won ? "won" : closed ? "lost" : "open",
        amount,
        currency: d.properties.deal_currency_code?.toUpperCase() ?? currency,
        createdAt,
        closedAt: won || closed ? when(d.properties.closedate) : null,
      });
    }
  }

  return { contacts, deals, unlinked };
}
