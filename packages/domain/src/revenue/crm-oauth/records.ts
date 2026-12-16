import { z } from "zod";
import type { ContactWrite, DealWrite } from "../crm-writer";
import { identityHash, normalizeEmail } from "../identity";
import { MAX_CRM_ROWS } from "../revenue.schema";
import type { CrmApi } from "./token-store";

/**
 * C3.2: contacts and deals from Salesforce and Zoho CRM, shaped like the HubSpot sync. Open leads
 * count as "lead", contacts as "qualified" (both CRMs convert a qualified lead into a contact);
 * won deals mark customers through attribution. Emails are hashed in memory and never stored.
 */
export interface CrmRecords {
  contacts: ContactWrite[];
  deals: DealWrite[];
  unlinked: number;
}

const AI_SOURCE = /\b(ai|chatgpt|openai|perplexity|gemini|claude|copilot)\b/i;
const when = (value: string | null | undefined) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};
const amountOf = (value: number | string | null | undefined) => {
  const text = value === null || value === undefined ? "0" : String(value);
  return /^\d+(\.\d+)?$/.test(text) ? text : "0";
};

function collector(salt: string, label: string) {
  const contacts: ContactWrite[] = [];
  const emails = new Map<string, string>();
  return {
    contacts,
    emails,
    add(
      id: string,
      rawEmail: string | null | undefined,
      created: string | null | undefined,
      stage: "lead" | "qualified",
      source: string | null | undefined,
    ) {
      const email = rawEmail ? normalizeEmail(rawEmail) : null;
      const createdAt = when(created);
      if (!email || !createdAt) return;
      emails.set(id, email);
      contacts.push({
        hash: identityHash(salt, email)!,
        createdAt,
        stage,
        selfReported: source && AI_SOURCE.test(source) ? `${label} lead source: ${source.slice(0, 80)}` : null,
      });
    },
  };
}

// ---------------------------------------------------------------- Salesforce (SOQL, REST v62.0)
const SF = "/services/data/v62.0/query?q=";
const soqlPage = <T extends z.ZodType>(record: T) =>
  z.object({ records: z.array(record), done: z.boolean(), nextRecordsUrl: z.string().optional() });

async function* soql<T>(api: CrmApi, query: string, record: z.ZodType<T>): AsyncGenerator<T[]> {
  let next: string | undefined = `${SF}${encodeURIComponent(query)}`;
  let fetched = 0;
  while (next && fetched < MAX_CRM_ROWS) {
    const page: { records: T[]; done: boolean; nextRecordsUrl?: string } | null = await api.get(next, soqlPage(record));
    if (!page) return;
    yield page.records;
    fetched += page.records.length;
    next = page.done ? undefined : page.nextRecordsUrl;
  }
}

const sfPerson = z.object({
  Id: z.string(),
  Email: z.string().nullable(),
  CreatedDate: z.string(),
  LeadSource: z.string().nullable(),
});
const sfOpportunity = z.object({
  Id: z.string(),
  Name: z.string().nullable(),
  Amount: z.number().nullable(),
  CreatedDate: z.string(),
  CloseDate: z.string().nullable(),
  IsClosed: z.boolean(),
  IsWon: z.boolean(),
  OpportunityContactRoles: z
    .object({ records: z.array(z.object({ ContactId: z.string().nullable(), IsPrimary: z.boolean() })) })
    .nullable(),
});

export async function salesforceRecords(api: CrmApi, salt: string): Promise<CrmRecords> {
  const org = await api.get(
    `${SF}${encodeURIComponent("SELECT DefaultCurrencyIsoCode FROM Organization")}`,
    soqlPage(z.object({ DefaultCurrencyIsoCode: z.string().nullable() })),
  );
  const currency = org?.records[0]?.DefaultCurrencyIsoCode ?? "USD";
  const c = collector(salt, "Salesforce");
  for await (const batch of soql(
    api,
    "SELECT Id, Email, CreatedDate, LeadSource FROM Lead WHERE Email != null AND IsConverted = false",
    sfPerson,
  ))
    for (const l of batch) c.add(l.Id, l.Email, l.CreatedDate, "lead", l.LeadSource);
  for await (const batch of soql(
    api,
    "SELECT Id, Email, CreatedDate, LeadSource FROM Contact WHERE Email != null",
    sfPerson,
  ))
    for (const p of batch) c.add(p.Id, p.Email, p.CreatedDate, "qualified", p.LeadSource);
  const deals: DealWrite[] = [];
  let unlinked = 0;
  const query =
    "SELECT Id, Name, Amount, CreatedDate, CloseDate, IsClosed, IsWon, (SELECT ContactId, IsPrimary FROM OpportunityContactRoles) FROM Opportunity";
  for await (const batch of soql(api, query, sfOpportunity)) {
    for (const o of batch) {
      const roles = [...(o.OpportunityContactRoles?.records ?? [])].sort(
        (a, b) => Number(b.IsPrimary) - Number(a.IsPrimary),
      );
      const email = roles.map((r) => (r.ContactId ? c.emails.get(r.ContactId) : undefined)).find(Boolean);
      const createdAt = when(o.CreatedDate);
      if (!email || !createdAt) {
        unlinked += 1;
        continue;
      }
      deals.push({
        hash: identityHash(salt, email)!,
        externalId: `salesforce:${o.Id}`,
        name: (o.Name ?? `Opportunity ${o.Id}`).slice(0, 200),
        status: o.IsWon ? "won" : o.IsClosed ? "lost" : "open",
        amount: amountOf(o.Amount),
        currency,
        createdAt,
        closedAt: o.IsClosed ? when(o.CloseDate) : null,
      });
    }
  }
  return { contacts: c.contacts, deals, unlinked };
}

/** The Salesforce org id, from the identity URL (…/id/<orgId>/<userId>). */
export const salesforceOrgId = (identity: string | undefined) =>
  identity?.match(/\/id\/([A-Za-z0-9]{15,18})\//)?.[1] ?? null;

// ---------------------------------------------------------------- Zoho CRM (REST v8)
const zohoPage = <T extends z.ZodType>(record: T) =>
  z.object({
    data: z.array(record),
    info: z.object({ more_records: z.boolean(), next_page_token: z.string().nullish() }).optional(),
  });

async function* zoho<T>(api: CrmApi, module: string, fields: string, record: z.ZodType<T>): AsyncGenerator<T[]> {
  let token: string | null | undefined;
  let fetched = 0;
  do {
    const page = await api.get(
      `/crm/v8/${module}?fields=${fields}&per_page=200${token ? `&page_token=${encodeURIComponent(token)}` : ""}`,
      zohoPage(record),
    );
    if (!page) return; // 204: no records
    yield page.data;
    fetched += page.data.length;
    token = page.info?.more_records ? page.info.next_page_token : null;
  } while (token && fetched < MAX_CRM_ROWS);
}

const zPerson = z.object({
  id: z.string(),
  Email: z.string().nullish(),
  Created_Time: z.string(),
  Lead_Source: z.string().nullish(),
});
const zDeal = z.object({
  id: z.string(),
  Deal_Name: z.string().nullish(),
  Amount: z.number().nullish(),
  Stage: z.string().nullish(),
  Created_Time: z.string(),
  Closing_Date: z.string().nullish(),
  Currency: z.string().nullish(),
  Contact_Name: z.object({ id: z.string() }).nullish(),
});
const zOrg = z.object({
  org: z.array(
    z.object({
      id: z.union([z.string(), z.number()]).transform(String),
      iso_code: z.string().nullish(),
      currency: z.string().nullish(),
    }),
  ),
});

export async function zohoOrg(api: CrmApi) {
  const org = (await api.get("/crm/v8/org", zOrg))?.org[0];
  const code = [org?.iso_code, org?.currency?.match(/([A-Z]{3})\)?$/)?.[1]].find((v) => v && /^[A-Z]{3}$/.test(v));
  return { id: org?.id ?? null, currency: code ?? "USD" };
}

export async function zohoRecords(api: CrmApi, salt: string): Promise<CrmRecords> {
  const { currency } = await zohoOrg(api);
  const c = collector(salt, "Zoho");
  for await (const batch of zoho(api, "Leads", "Email,Created_Time,Lead_Source", zPerson))
    for (const l of batch) c.add(l.id, l.Email, l.Created_Time, "lead", l.Lead_Source);
  for await (const batch of zoho(api, "Contacts", "Email,Created_Time,Lead_Source", zPerson))
    for (const p of batch) c.add(p.id, p.Email, p.Created_Time, "qualified", p.Lead_Source);
  const deals: DealWrite[] = [];
  let unlinked = 0;
  for await (const batch of zoho(
    api,
    "Deals",
    "Deal_Name,Amount,Stage,Created_Time,Closing_Date,Currency,Contact_Name",
    zDeal,
  )) {
    for (const d of batch) {
      const email = d.Contact_Name ? c.emails.get(d.Contact_Name.id) : undefined;
      const createdAt = when(d.Created_Time);
      if (!email || !createdAt) {
        unlinked += 1;
        continue;
      }
      const stage = d.Stage ?? "";
      const status = /closed.*won/i.test(stage) ? "won" : /closed.*lost/i.test(stage) ? "lost" : "open";
      deals.push({
        hash: identityHash(salt, email)!,
        externalId: `zoho:${d.id}`,
        name: (d.Deal_Name ?? `Deal ${d.id}`).slice(0, 200),
        status,
        amount: amountOf(d.Amount),
        currency: d.Currency && /^[A-Z]{3}$/.test(d.Currency) ? d.Currency : currency,
        createdAt,
        closedAt: status === "open" ? null : when(d.Closing_Date),
      });
    }
  }
  return { contacts: c.contacts, deals, unlinked };
}
