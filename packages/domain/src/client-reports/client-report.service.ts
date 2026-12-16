import { createHash, randomBytes } from "node:crypto";
import { isUuid, notFound } from "@statwide/core";
import { encryptSecret, secretsConfigured } from "@statwide/core/secrets";
import { withReportToken, withTenant } from "@statwide/db";
import { assertPermission, can, resolveTenantById, type TenantContext } from "@statwide/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { getConversion } from "../conversion/conversion.service";
import { parseInput } from "../shared/parse-input";
import { getVisibilityOverview } from "../visibility/visibility.service";

export const REPORT_DAYS = 30;
const TOKEN = /^swr_[A-Za-z0-9_-]{43}$/;
const TOUCH_EVERY_MS = 10 * 60_000;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
/** A16: encryption context of a link token kept for scheduled emails. */
export const reportTokenContext = (organizationId: string) => `report:${organizationId}`;

export const reportBrandingSchema = z.object({
  name: z.string().trim().max(80).optional(),
  color: z.union([z.literal(""), z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1a73e8")]).optional(),
  logoUrl: z
    .union([
      z.literal(""),
      z
        .url()
        .max(500)
        .refine((u) => u.startsWith("https://"), "Use an https:// logo address"),
    ])
    .optional(),
});

/** A17: the agency's name, colour and logo on its client report links. */
export async function updateReportBranding(ctx: TenantContext, raw: unknown): Promise<void> {
  assertPermission(ctx, "report:share");
  const input = parseInput(reportBrandingSchema, raw);
  await withTenant(ctx.organizationId, async (tx) => {
    await tx.organization.update({
      where: { id: ctx.organizationId },
      data: {
        reportName: input.name || null,
        reportColor: input.color || null,
        reportLogoUrl: input.logoUrl || null,
      },
    });
    await recordAudit(tx, ctx, {
      action: "report.branding_updated",
      targetType: "organization",
      targetId: ctx.organizationId,
    });
  });
}

export async function getReportBranding(ctx: TenantContext) {
  assertPermission(ctx, "report:share");
  return withTenant(ctx.organizationId, (tx) =>
    tx.organization.findUniqueOrThrow({
      where: { id: ctx.organizationId },
      select: { reportName: true, reportColor: true, reportLogoUrl: true },
    }),
  );
}

export const createReportLinkSchema = z.object({
  name: z.string().trim().min(2).max(80),
  includeRevenue: z.boolean().default(false),
  expiresInDays: z.coerce.number().int().min(1).max(365).optional(),
});

/**
 * Creates a read-only link to one brand's report. The link shows what its creator may see; with
 * revenue it also needs revenue access. The full link token is returned once; only its hash is kept.
 */
export async function createReportLink(ctx: TenantContext, brandId: string, raw: unknown) {
  assertPermission(ctx, "report:share");
  const input = parseInput(createReportLinkSchema, raw);
  if (input.includeRevenue) assertPermission(ctx, "revenue:read");
  const token = `swr_${randomBytes(32).toString("base64url")}`;
  const link = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const created = await tx.reportLink.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        name: input.name,
        tokenHash: hashToken(token),
        tokenSealed: secretsConfigured() ? encryptSecret(token, reportTokenContext(ctx.organizationId)) : null,
        prefix: token.slice(0, 10),
        includeRevenue: input.includeRevenue,
        createdById: ctx.userId,
        expiresAt: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000) : null,
      },
      select: { id: true, name: true, prefix: true, includeRevenue: true, expiresAt: true },
    });
    await recordAudit(tx, ctx, {
      action: "report.link_created",
      targetType: "report_link",
      targetId: created.id,
      metadata: { brandId, includeRevenue: input.includeRevenue },
    });
    return created;
  });
  return { ...link, token };
}

export async function listReportLinks(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "report:share");
  if (!isUuid(brandId)) throw notFound("Brand");
  const rows = await withTenant(ctx.organizationId, (tx) =>
    tx.reportLink.findMany({
      where: { brandId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        prefix: true,
        includeRevenue: true,
        expiresAt: true,
        revokedAt: true,
        lastViewedAt: true,
        createdAt: true,
        tokenSealed: true,
        recipients: true,
        frequency: true,
        nextSendAt: true,
        lastSentAt: true,
      },
    }),
  );
  // The sealed token never leaves the server; the list only says whether emails are possible.
  return rows.map(({ tokenSealed, ...row }) => ({ ...row, schedulable: tokenSealed !== null }));
}

export async function revokeReportLink(ctx: TenantContext, linkId: string): Promise<void> {
  assertPermission(ctx, "report:share");
  if (!isUuid(linkId)) throw notFound("Report link");
  await withTenant(ctx.organizationId, async (tx) => {
    const link = await tx.reportLink.findFirst({ where: { id: linkId, revokedAt: null }, select: { id: true } });
    if (!link) throw notFound("Report link");
    await tx.reportLink.update({ where: { id: link.id }, data: { revokedAt: new Date() } });
    await recordAudit(tx, ctx, { action: "report.link_revoked", targetType: "report_link", targetId: link.id });
  });
}

/**
 * The public report behind a link, or null for any invalid, revoked or expired link or one whose
 * creator lost access (all look the same to the visitor). Only summary figures leave the app:
 * no prompts' answers, no contacts, no settings.
 */
/**
 * `touch: false` (scheduled emails) leaves "last viewed" alone: nobody opened the link.
 * `organizationId` (A17, page served on an agency's own domain): only that organization's links.
 */
export async function getSharedReport(
  token: string,
  now = new Date(),
  options: { touch?: boolean; organizationId?: string } = {},
) {
  if (!TOKEN.test(token)) return null;
  const tokenHash = hashToken(token);
  const link = await withReportToken(tokenHash, (tx) =>
    tx.reportLink.findFirst({
      where: { tokenHash },
      select: {
        id: true,
        organizationId: true,
        brandId: true,
        createdById: true,
        includeRevenue: true,
        revokedAt: true,
        expiresAt: true,
        lastViewedAt: true,
      },
    }),
  );
  if (!link || link.revokedAt || (link.expiresAt && link.expiresAt <= now)) return null;
  if (options.organizationId && link.organizationId !== options.organizationId) return null;
  let ctx: TenantContext;
  try {
    ctx = await resolveTenantById(link.createdById, link.organizationId);
  } catch {
    return null;
  }
  if (!can(ctx, "report:share") || (link.includeRevenue && !can(ctx, "revenue:read"))) return null;

  const visibility = await getVisibilityOverview(ctx, link.brandId, REPORT_DAYS);
  const conversion = link.includeRevenue ? await getConversion(ctx, link.brandId, { days: REPORT_DAYS }) : null;
  const meta = await withTenant(link.organizationId, async (tx) => {
    const due = !link.lastViewedAt || now.getTime() - link.lastViewedAt.getTime() > TOUCH_EVERY_MS;
    if (options.touch !== false && due)
      await tx.reportLink.update({ where: { id: link.id }, data: { lastViewedAt: now } });
    const [org, brand] = await Promise.all([
      tx.organization.findUniqueOrThrow({
        where: { id: link.organizationId },
        select: { name: true, reportName: true, reportColor: true, reportLogoUrl: true },
      }),
      tx.brand.findUniqueOrThrow({ where: { id: link.brandId }, select: { name: true } }),
    ]);
    return { org, brand };
  });

  return {
    days: REPORT_DAYS,
    brandName: meta.brand.name,
    branding: {
      name: meta.org.reportName ?? meta.org.name,
      color: meta.org.reportColor,
      logoUrl: meta.org.reportLogoUrl,
    },
    totalAnswers: visibility.totalAnswers,
    entities: visibility.entities.map((e) => ({
      name: e.name,
      isBrand: e.competitorId === null,
      mentionRate: e.mentionRate,
      shareOfVoice: e.shareOfVoice,
      averagePosition: e.averagePosition,
    })),
    engines: visibility.engines.map((e) => ({
      engine: e.engine,
      answers: e.answers,
      mentionRate: e.brandMentionRate,
    })),
    daily: visibility.daily,
    topDomains: visibility.topDomains.slice(0, 5).map((d) => ({ domain: d.domain, citations: d.citations })),
    results: conversion
      ? {
          visits: conversion.totals.visits,
          leads: conversion.totals.leads,
          orders: conversion.totals.orders,
          revenue: Object.fromEntries(Object.entries(conversion.totals.revenue).map(([c, m]) => [c, m.toString()])),
        }
      : null,
  };
}
export type SharedReport = NonNullable<Awaited<ReturnType<typeof getSharedReport>>>;
