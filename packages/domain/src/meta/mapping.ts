import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { normalizeEmail } from "../revenue/identity";

/** "12.34" (account currency, major units) → 12_340_000 micros, exact (no floating point). */
export function decimalToMicros(value: string): bigint {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) throw new Error(`Not a decimal amount: ${value}`);
  const [, sign, whole, fraction = ""] = match;
  const micros = BigInt(whole!) * 1_000_000n + BigInt((fraction + "000000").slice(0, 6));
  return sign ? -micros : micros;
}

/** Decimals of a currency's smallest unit (INR 2, JPY 0), as Meta uses for budgets. */
export function currencyDecimals(currency: string): number {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/** Micros → Meta budget amount in the currency's minimum denomination (rounded down). */
export function microsToMinorUnits(micros: bigint, currency: string): bigint {
  return micros / 10n ** BigInt(6 - currencyDecimals(currency));
}

export interface InsightRow {
  campaign_name?: string | null;
  date_start: string;
  spend?: string | null;
  impressions?: string | null;
  clicks?: string | null;
  actions?: { action_type: string; value: string }[] | null;
  action_values?: { action_type: string; value: string }[] | null;
}

/** Aggregated action types only, so pixel and on-Meta variants of the same event are not double counted. */
const CONVERSION_TYPES = new Set(["lead", "purchase", "complete_registration"]);

export function insightToDay(row: InsightRow) {
  const sum = (items: { action_type: string; value: string }[] | null | undefined, types: Set<string>) =>
    (items ?? []).filter((a) => types.has(a.action_type)).reduce((n, a) => n + Number(a.value || 0), 0);
  const value = (row.action_values ?? []).some((a) => a.action_type === "purchase")
    ? sum(row.action_values, new Set(["purchase"]))
    : null;
  return {
    campaign: (row.campaign_name ?? "").trim() || "(unnamed campaign)",
    day: row.date_start,
    impressions: Number.parseInt(row.impressions ?? "0", 10) || 0,
    clicks: Number.parseInt(row.clicks ?? "0", 10) || 0,
    costMicros: decimalToMicros(row.spend ?? "0"),
    conversions: sum(row.actions, CONVERSION_TYPES).toFixed(2),
    conversionValue: value === null ? null : value.toFixed(2),
  };
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Meta Conversions API user data: normalized, then SHA-256 (raw values never leave the app). */
export function hashedUserData(lead: { email: string; phone: string | null; name: string | null }) {
  const email = normalizeEmail(lead.email);
  const digits = lead.phone?.replace(/\D/g, "") ?? "";
  const [first, ...rest] = (lead.name ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  return {
    ...(email ? { em: [sha256(email)] } : {}),
    // Meta expects the country code; a number typed without it may not match.
    ...(digits.length >= 7 ? { ph: [sha256(digits)] } : {}),
    ...(first ? { fn: [sha256(first)] } : {}),
    ...(rest.length ? { ln: [sha256(rest.join(" "))] } : {}),
  };
}

export type CapiEventName = "Lead" | "QualifiedLead" | "ConvertedLead";

/**
 * One Conversions API event. A captured lead is a website event; later status changes are CRM
 * ("system_generated") events, which Meta's conversion-leads optimization uses.
 */
export function capiEvent(
  name: CapiEventName,
  lead: { id: string; email: string; phone: string | null; name: string | null; pageUrl: string; createdAt: Date },
  now: Date,
) {
  const website = name === "Lead";
  return {
    event_name: name,
    event_time: Math.floor((website ? lead.createdAt : now).getTime() / 1000),
    event_id: `${lead.id}:${name}`,
    action_source: website ? "website" : "system_generated",
    ...(website ? { event_source_url: lead.pageUrl } : {}),
    user_data: hashedUserData(lead),
    custom_data: { event_source: website ? "website" : "crm", lead_event_source: "Acknowleg" },
  };
}

/** X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(app secret, raw body). */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", appSecret).update(rawBody).digest("hex"));
  const given = Buffer.from(header.slice(7));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Lead Ads `field_data` → the lead's fields (standard keys mapped, the rest kept as extra). */
export function leadgenFields(fieldData: { name: string; values: string[] }[]) {
  const value = (names: string[]) =>
    fieldData.find((f) => names.includes(f.name.toLowerCase()))?.values[0]?.trim() || null;
  const first = value(["first_name"]);
  const last = value(["last_name"]);
  const known = new Set([
    "email",
    "full_name",
    "first_name",
    "last_name",
    "phone_number",
    "phone",
    "company_name",
    "company",
  ]);
  return {
    email: value(["email"]),
    name: value(["full_name"]) ?? ([first, last].filter(Boolean).join(" ") || null),
    phone: value(["phone_number", "phone"]),
    company: value(["company_name", "company"]),
    extra: Object.fromEntries(
      fieldData.filter((f) => !known.has(f.name.toLowerCase())).map((f) => [f.name, f.values.join(", ")]),
    ) as Record<string, string>,
  };
}
