import { isUuid, notFound } from "@statwide/core";
import { withTenant } from "@statwide/db";
import { assertPermission, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import type { JobQueue } from "@statwide/jobs";
import { recordAudit } from "../audit";
import { queueCapiEvent } from "../meta/capi.job";
import { parseInput } from "../shared/parse-input";
import { AI_TOUCHES, LEAD_STATUSES, leadFilterSchema, LIST_LIMIT } from "./leads.schema";
import { scoreLead } from "./score";

const DAY_MS = 24 * 60 * 60 * 1000;

const leadSelect = {
  id: true,
  email: true,
  name: true,
  phone: true,
  company: true,
  message: true,
  fields: true,
  formName: true,
  pageUrl: true,
  channel: true,
  aiEngine: true,
  aiTouch: true,
  aiTouchEngine: true,
  status: true,
  crmStatus: true,
  crmError: true,
  createdAt: true,
  assignedUserId: true,
  assignedUser: { select: { name: true } },
} as const;

/** LEAD-02: the brand's leads, newest first, with counts by AI involvement for the period. */
export async function listLeads(ctx: TenantContext, brandId: string, rawFilter: unknown = {}) {
  assertPermission(ctx, "revenue:read");
  const filter = parseInput(leadFilterSchema, rawFilter);
  if (!isUuid(brandId)) throw notFound("Brand");
  const since = new Date(Date.now() - filter.days * DAY_MS);
  return withTenant(ctx.organizationId, async (tx) => {
    const base = { organizationId: ctx.organizationId, brandId, createdAt: { gte: since } };
    const [leads, groups] = await Promise.all([
      tx.lead.findMany({
        where: {
          ...base,
          ...(filter.aiTouch ? { aiTouch: filter.aiTouch } : {}),
          ...(filter.status ? { status: filter.status } : {}),
          ...(filter.owner === "me" ? { assignedUserId: ctx.userId } : {}),
          ...(filter.owner === "none" ? { assignedUserId: null } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: LIST_LIMIT,
        select: leadSelect,
      }),
      tx.lead.groupBy({ by: ["aiTouch"], where: { ...base, status: { not: "spam" } }, _count: { _all: true } }),
    ]);
    const counts = Object.fromEntries(AI_TOUCHES.map((t) => [t, 0])) as Record<(typeof AI_TOUCHES)[number], number>;
    for (const g of groups) counts[g.aiTouch as keyof typeof counts] = g._count._all;
    return { leads: leads.map((lead) => ({ ...lead, ...scoreLead(lead) })), counts, filter };
  });
}

async function findLead(ctx: TenantContext, leadId: string) {
  if (!isUuid(leadId)) throw notFound("Lead");
  return withTenant(ctx.organizationId, async (tx) => {
    const lead = await tx.lead.findFirst({ where: { id: leadId, organizationId: ctx.organizationId } });
    if (!lead) throw notFound("Lead");
    return lead;
  });
}

/**
 * Sets a lead's status. Becoming qualified or won also sends a CRM event to Meta when the brand's
 * Conversions API is on (META-04), so Meta can optimize for leads that turn into customers.
 */
export async function updateLeadStatus(
  ctx: TenantContext,
  leadId: string,
  rawStatus: unknown,
  queue?: JobQueue,
): Promise<void> {
  assertPermission(ctx, "lead:manage");
  const status = parseInput(z.enum(LEAD_STATUSES), rawStatus);
  const lead = await findLead(ctx, leadId);
  const capi = await withTenant(ctx.organizationId, async (tx) => {
    await tx.lead.update({ where: { id: lead.id }, data: { status } });
    await recordAudit(tx, ctx, {
      action: "lead.status_changed",
      targetType: "lead",
      targetId: lead.id,
      metadata: { from: lead.status, to: status },
    });
    return tx.adPlatformConnection.count({
      where: { brandId: lead.brandId, platform: "meta", capiEnabled: true, secret: { not: null } },
    });
  });
  const event = status === "qualified" ? "QualifiedLead" : status === "won" ? "ConvertedLead" : null;
  if (queue && event && status !== lead.status)
    await queueCapiEvent(
      queue,
      { organizationId: ctx.organizationId, brandId: lead.brandId, leadId: lead.id, event },
      capi > 0,
    );
}

/** Privacy requests: removes the lead and its contact details for good (admins). */
export async function deleteLead(ctx: TenantContext, leadId: string): Promise<void> {
  assertPermission(ctx, "revenue:manage");
  const lead = await findLead(ctx, leadId);
  await withTenant(ctx.organizationId, async (tx) => {
    await tx.lead.delete({ where: { id: lead.id } });
    await recordAudit(tx, ctx, { action: "lead.deleted", targetType: "lead", targetId: lead.id });
  });
}

/** Spreadsheet-safe cell: quoted, and formulas neutralized (CSV injection). */
function cell(value: unknown): string {
  let text =
    value === null || value === undefined
      ? ""
      : value instanceof Date
        ? value.toISOString()
        : typeof value === "string"
          ? value
          : JSON.stringify(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export async function leadsCsv(ctx: TenantContext, brandId: string, rawFilter: unknown = {}): Promise<string> {
  const { leads } = await listLeads(ctx, brandId, rawFilter);
  const header = [
    "created_at",
    "email",
    "name",
    "phone",
    "company",
    "message",
    "form",
    "page_url",
    "channel",
    "ai_engine",
    "ai_touch",
    "ai_touch_engine",
    "status",
    "other_fields",
  ];
  const rows = leads.map((l) =>
    [
      l.createdAt,
      l.email,
      l.name,
      l.phone,
      l.company,
      l.message,
      l.formName,
      l.pageUrl,
      l.channel,
      l.aiEngine,
      l.aiTouch,
      l.aiTouchEngine,
      l.status,
      JSON.stringify(l.fields),
    ]
      .map(cell)
      .join(","),
  );
  return [header.join(","), ...rows].join("\r\n");
}
