import { getAdCreativeWriter } from "@acknowleg/answer-engines";
import { isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { recordAudit } from "../audit";
import { requireBrand } from "../brands/brand.service";
import { parseInput } from "../shared/parse-input";
import { creativeBriefSchema, generateCreativesJob, variantDecisionSchema } from "./ad-creatives.schema";
import type { AdFlag, CreativeFields } from "./verify-ad-creative";

const LIST_LIMIT = 50;

/** True when the URL's host is the brand's domain or one of its subdomains. */
export function isBrandHost(url: string, brandDomain: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
    const domain = brandDomain.toLowerCase();
    return host === domain || host.endsWith(`.${domain}`);
  } catch {
    return false;
  }
}

/** ADV-07: stores a brief and queues the drafts. Competitor ads are given as context only. */
export async function requestCreatives(ctx: TenantContext, queue: JobQueue, brandId: string, input: unknown) {
  assertPermission(ctx, "ads:write");
  if (!getAdCreativeWriter()) throw validationFailed("No AI model is configured to write ad copy");
  const brief = parseInput(creativeBriefSchema, input);
  const set = await withTenant(ctx.organizationId, async (tx) => {
    const brand = await requireBrand(tx, ctx, brandId);
    if (brief.landingUrl && !isBrandHost(brief.landingUrl, brand.domain))
      throw validationFailed(`The landing page must be on ${brand.domain}`, {
        fieldErrors: { landingUrl: `Use a page on ${brand.domain}` },
      });
    if (brief.competitorAdIds.length) {
      const found = await tx.competitorAd.count({ where: { id: { in: brief.competitorAdIds }, brandId } });
      if (found !== brief.competitorAdIds.length) throw notFound("Competitor ad");
    }
    const created = await tx.adCreativeSet.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        platform: brief.platform,
        brief,
        createdById: ctx.userId,
      },
    });
    await recordAudit(tx, ctx, {
      action: "ads.creatives_requested",
      targetType: "ad_creative_set",
      targetId: created.id,
      metadata: { platform: brief.platform, contextAds: brief.competitorAdIds.length },
    });
    return created;
  });
  await enqueueJob(
    queue,
    generateCreativesJob,
    { setId: set.id },
    { organizationId: ctx.organizationId, createdById: ctx.userId, idempotencyKey: set.id },
  );
  return set;
}

/** The brand's creative sets, newest first, with counts of approved variants. */
export async function listCreativeSets(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const sets = await tx.adCreativeSet.findMany({
      where: { brandId },
      orderBy: { createdAt: "desc" },
      take: LIST_LIMIT,
      include: { variants: { select: { status: true } } },
    });
    return {
      available: getAdCreativeWriter() !== null,
      sets: sets.map((set) => ({
        id: set.id,
        platform: set.platform,
        status: set.status,
        objective: creativeBriefSchema.safeParse(set.brief).data?.objective ?? "",
        createdAt: set.createdAt,
        variants: set.variants.length,
        approved: set.variants.filter((v) => v.status === "approved").length,
      })),
    };
  });
}

const evidenceSchema = z.array(z.object({ id: z.string(), text: z.string(), link: z.string().nullable() }));
const flagsSchema = z.array(z.object({ kind: z.string(), message: z.string() }));
const droppedSchema = z.record(z.string(), z.number());

/** One creative set with its brief, evidence and verified variants. */
export async function getCreativeSet(ctx: TenantContext, brandId: string, setId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const set = isUuid(setId)
      ? await tx.adCreativeSet.findFirst({
          where: { id: setId, brandId },
          include: { variants: { orderBy: { position: "asc" } } },
        })
      : null;
    if (!set) throw notFound("Creative set");
    const brief = creativeBriefSchema.parse(set.brief);
    const contextAds = brief.competitorAdIds.length
      ? await tx.competitorAd.findMany({
          where: { id: { in: brief.competitorAdIds }, brandId },
          select: { id: true, titles: true, bodies: true, competitor: { select: { name: true } } },
        })
      : [];
    return {
      id: set.id,
      platform: set.platform,
      status: set.status,
      error: set.error,
      brief,
      contextAds,
      engine: set.engine,
      model: set.model,
      writerVersion: set.writerVersion,
      createdAt: set.createdAt,
      evidence: evidenceSchema.parse(set.evidence),
      dropped: droppedSchema.parse(set.dropped),
      variants: set.variants.map((v) => ({
        id: v.id,
        angle: v.angle,
        fields: v.fields as unknown as CreativeFields,
        cta: v.cta,
        cites: v.cites,
        flags: flagsSchema.parse(v.flags) as AdFlag[],
        status: v.status,
        decidedAt: v.decidedAt,
      })),
    };
  });
}

/** ADV-07: approve or reject one draft. Approval only marks it ready to copy or export. */
export async function decideVariant(ctx: TenantContext, brandId: string, variantId: string, input: unknown) {
  assertPermission(ctx, "ads:approve");
  const { decision } = parseInput(variantDecisionSchema, input);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const variant = isUuid(variantId)
      ? await tx.adCreativeVariant.findFirst({ where: { id: variantId, set: { brandId } } })
      : null;
    if (!variant) throw notFound("Ad variant");
    const updated = await tx.adCreativeVariant.update({
      where: { id: variant.id },
      data: { status: decision, decidedById: ctx.userId, decidedAt: new Date() },
    });
    await recordAudit(tx, ctx, {
      action: decision === "approved" ? "ads.creative_approved" : "ads.creative_rejected",
      targetType: "ad_creative_variant",
      targetId: variant.id,
    });
    return updated;
  });
}

function csvCell(value: string): string {
  // A leading =, +, - or @ would run as a formula when the file is opened in a spreadsheet.
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * Approved variants as CSV: Google Ads Editor's responsive search ad columns (Headline 1–15,
 * Description 1–4, Final URL), or simple columns for Meta and LinkedIn.
 */
export async function exportApprovedCreatives(ctx: TenantContext, brandId: string, setId: string) {
  const set = await getCreativeSet(ctx, brandId, setId);
  const approved = set.variants.filter((v) => v.status === "approved");
  if (approved.length === 0) throw validationFailed("Approve at least one variant to export");
  const rows: string[][] = [];
  if (set.platform === "google_rsa") {
    rows.push([
      "Ad type",
      ...Array.from({ length: 15 }, (_, i) => `Headline ${i + 1}`),
      ...Array.from({ length: 4 }, (_, i) => `Description ${i + 1}`),
      "Final URL",
    ]);
    for (const v of approved) {
      const f = v.fields;
      if (f.platform !== "google_rsa") continue;
      rows.push([
        "Responsive search ad",
        ...Array.from({ length: 15 }, (_, i) => f.headlines[i] ?? ""),
        ...Array.from({ length: 4 }, (_, i) => f.descriptions[i] ?? ""),
        set.brief.landingUrl ?? "",
      ]);
    }
  } else {
    rows.push(["Angle", "Primary text", "Headline", "Description", "Call to action", "Landing page"]);
    for (const v of approved) {
      const f = v.fields;
      if (f.platform === "google_rsa") continue;
      rows.push([v.angle, f.primaryText, f.headline, f.description ?? "", v.cta ?? "", set.brief.landingUrl ?? ""]);
    }
  }
  return {
    filename: `ad-copy-${set.platform}-${set.createdAt.toISOString().slice(0, 10)}.csv`,
    csv: rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n",
  };
}
