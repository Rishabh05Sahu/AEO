import { parseDay, plainNumber } from "../ads/report-parser";
import { parseDelimited } from "../sheets/csv";

/**
 * Contact and deal exports from HubSpot, Salesforce and Pipedrive (column names lower-cased).
 * Emails are returned to the caller for hashing and never stored.
 */
const CONTACT_COLUMNS = {
  email: ["email", "email address", "e-mail", "contact email", "person - email", "primary email"],
  created: [
    "create date",
    "created date",
    "created",
    "created at",
    "date created",
    "person - person created",
    "lead created date",
  ],
  stage: ["lifecycle stage", "lead status", "stage", "status", "person - label"],
  selfReported: [
    "how did you hear about us?",
    "how did you hear about us",
    "self-reported source",
    "self reported source",
    "lead source",
    "source",
  ],
} as const;

const DEAL_COLUMNS = {
  id: ["deal id", "record id", "opportunity id", "deal - id", "id"],
  name: ["deal name", "opportunity name", "deal - title", "title", "name"],
  amount: ["amount", "deal amount", "deal - value", "value", "amount (usd)"],
  currency: ["currency", "deal currency code", "deal - currency", "currency iso code", "amount currency"],
  stage: ["deal stage", "stage", "deal - status", "status"],
  created: ["create date", "created date", "deal - deal created", "created", "created at"],
  closed: ["close date", "closed date", "deal - won time", "won time", "closed at"],
  email: [
    "contact email",
    "associated contact",
    "associated contacts",
    "primary contact email",
    "person - email",
    "email",
  ],
} as const;

const EMAIL = /[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[A-Za-z]{2,}/;

function header<T extends Record<string, readonly string[]>>(rows: string[][], columns: T, required: (keyof T)[]) {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const names = rows[i]!.map((c) => c.toLowerCase());
    const index = Object.fromEntries(
      Object.entries(columns).map(([field, aliases]) => [
        field,
        aliases.map((a) => names.indexOf(a)).find((n) => n >= 0) ?? -1,
      ]),
    ) as Record<keyof T, number>;
    if (required.every((f) => index[f] >= 0)) return { at: i, index };
  }
  return null;
}

/** "2026-11-30", "2026-11-30 14:05", ISO with zone, "Nov 30, 2026", "11/30/2026" → Date (UTC). */
export function parseWhen(value: string): Date | null {
  const v = value.trim();
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(v)) {
    const withZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(v) ? v : `${v.replace(" ", "T")}Z`;
    const date = new Date(withZone);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const day = parseDay(v);
  return day ? new Date(`${day}T00:00:00Z`) : null;
}

export function contactStage(value: string): "lead" | "qualified" | "customer" {
  const v = value.toLowerCase().replace(/[\s_-]/g, "");
  if (/^(customer|closedwon|won|evangelist)$/.test(v)) return "customer";
  if (/^(mql|sql|marketingqualifiedlead|salesqualifiedlead|opportunity|qualified)$/.test(v)) return "qualified";
  return "lead";
}

export function dealStatus(value: string): "open" | "won" | "lost" {
  const v = value.toLowerCase().replace(/[\s_-]/g, "");
  if (/^(closed)?won$/.test(v)) return "won";
  if (/^(closed)?lost$/.test(v)) return "lost";
  return "open";
}

export interface ContactRow {
  email: string;
  createdAt: Date;
  stage: "lead" | "qualified" | "customer";
  selfReported: string | null;
}

export function parseContacts(text: string) {
  const rows = parseDelimited(text);
  const head = header(rows, CONTACT_COLUMNS, ["email", "created"]);
  if (!head)
    return { rows: [] as ContactRow[], problems: ["No header with an email and a create date column was found"] };
  const out: ContactRow[] = [];
  const problems: string[] = [];
  rows.slice(head.at + 1).forEach((r, n) => {
    const cell = (f: keyof typeof CONTACT_COLUMNS) => (head.index[f] >= 0 ? (r[head.index[f]] ?? "") : "");
    const email = EMAIL.exec(cell("email"))?.[0];
    const createdAt = parseWhen(cell("created"));
    if (!email || !createdAt) {
      problems.push(`row ${head.at + n + 2}: missing email or create date`);
      return;
    }
    out.push({
      email,
      createdAt,
      stage: contactStage(cell("stage")),
      selfReported: cell("selfReported").slice(0, 300) || null,
    });
  });
  return { rows: out, problems: problems.slice(0, 20) };
}

export interface DealRow {
  externalId: string;
  name: string;
  email: string;
  amount: string;
  currency: string | null;
  status: "open" | "won" | "lost";
  createdAt: Date;
  closedAt: Date | null;
}

export function parseDeals(text: string) {
  const rows = parseDelimited(text);
  const head = header(rows, DEAL_COLUMNS, ["id", "amount", "stage", "created", "email"]);
  if (!head)
    return {
      rows: [] as DealRow[],
      problems: ["No header with deal id, amount, stage, create date and contact email columns was found"],
    };
  const out: DealRow[] = [];
  const problems: string[] = [];
  rows.slice(head.at + 1).forEach((r, n) => {
    const cell = (f: keyof typeof DEAL_COLUMNS) => (head.index[f] >= 0 ? (r[head.index[f]] ?? "") : "");
    const line = `row ${head.at + n + 2}`;
    const email = EMAIL.exec(cell("email"))?.[0];
    const amount = plainNumber(cell("amount"));
    const createdAt = parseWhen(cell("created"));
    if (!cell("id") || !email || amount === null || !createdAt) {
      problems.push(`${line}: missing id, contact email, amount or create date`);
      return;
    }
    const status = dealStatus(cell("stage"));
    out.push({
      externalId: cell("id").slice(0, 100),
      name: (cell("name") || cell("id")).slice(0, 200),
      email,
      amount,
      currency: /^[A-Za-z]{3}$/.test(cell("currency")) ? cell("currency").toUpperCase() : null,
      status,
      createdAt,
      closedAt: status === "open" ? null : parseWhen(cell("closed")),
    });
  });
  return { rows: out, problems: problems.slice(0, 20) };
}
