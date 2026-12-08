import { AD_CREATIVE_WRITER_VERSION, getAdCreativeWriter, type EvidenceItem } from "@acknowleg/answer-engines";
import { withTenant, type Prisma } from "@acknowleg/db";
import { NonRetryableJobError, registerJob } from "@acknowleg/jobs";
import { tenantKey } from "@acknowleg/storage";
import { meteredModelCall } from "../competitors/model-call";
import { fetchAllowedPage } from "../competitors/monitoring/fetch-page";
import { htmlToText } from "../competitors/monitoring/page-text";
import { buildContentEvidence } from "../content/evidence";
import {
  creativeBriefSchema,
  generateCreativesJob,
  MIN_CREATIVE_EVIDENCE,
  VARIANTS_PER_PLATFORM,
  type CreativeBrief,
} from "./ad-creatives.schema";
import { verifyAdCreative } from "./verify-ad-creative";

const toJson = (value: unknown) => value as Prisma.InputJsonValue;
const LANDING_CHUNKS = 6;
const LANDING_CHUNK_CHARS = 400;

export interface PackEntry extends EvidenceItem {
  link: string | null;
}

/** The landing page's visible text, in a few chunks (L1…), when robots.txt allows reading it. */
async function landingEvidence(url: string): Promise<{ items: PackEntry[]; status: string | null }> {
  const page = await fetchAllowedPage(url);
  if (!page.ok) return { items: [], status: page.status };
  const text = htmlToText(page.html);
  const chunks: string[] = [];
  let current = "";
  for (const line of text.lines) {
    if (current && current.length + line.length > LANDING_CHUNK_CHARS) {
      chunks.push(current);
      current = "";
      if (chunks.length >= LANDING_CHUNKS) break;
    }
    current = current ? `${current} ${line}` : line;
  }
  if (current && chunks.length < LANDING_CHUNKS) chunks.push(current);
  return {
    items: chunks.map((chunk, i) => ({ id: `L${i + 1}`, text: `Landing page says: ${chunk}`, link: page.finalUrl })),
    status: null,
  };
}

async function fail(organizationId: string, setId: string, error: string) {
  await withTenant(organizationId, (tx) =>
    tx.adCreativeSet.updateMany({ where: { id: setId, status: "pending" }, data: { status: "failed", error } }),
  );
}

/**
 * Builds the evidence pack (brand claims C…, description B1, landing page L…), has the model draft
 * variants, verifies them by code and stores the ones that pass. Nothing is sent to an ad platform.
 */
export const generateCreativesRegistration = registerJob(generateCreativesJob, async (ctx) => {
  const { organizationId, input } = ctx;
  const writer = getAdCreativeWriter();
  if (!writer) {
    await fail(organizationId, input.setId, "No AI model is configured to write ad copy");
    throw new NonRetryableJobError("No AI model is configured to write ad copy");
  }
  const loaded = await withTenant(organizationId, async (tx) => {
    const set = await tx.adCreativeSet.findFirst({
      where: { id: input.setId },
      include: { brand: { select: { id: true, name: true, domain: true, description: true } } },
    });
    if (!set || set.status !== "pending") return null;
    const brief: CreativeBrief = creativeBriefSchema.parse(set.brief);
    const claims = await buildContentEvidence(tx, {
      organizationId,
      brandId: set.brandId,
      brandName: set.brand.name,
      competitor: null,
    });
    const competitorAds = brief.competitorAdIds.length
      ? await tx.competitorAd.findMany({
          where: { id: { in: brief.competitorAdIds }, brandId: set.brandId },
          select: { id: true, titles: true, bodies: true, descriptions: true },
        })
      : [];
    return { set, brief, claims, competitorAds };
  });
  if (!loaded) return { status: "skipped" };
  const { set, brief, claims, competitorAds } = loaded;

  try {
    const pack: PackEntry[] = claims.map((c) => ({ id: c.id, text: c.text, link: c.link ?? null }));
    if (set.brand.description?.trim())
      pack.push({
        id: "B1",
        text: `${set.brand.name} describes itself as: ${set.brand.description.trim()}`,
        link: null,
      });
    let landingStatus: string | null = null;
    if (brief.landingUrl) {
      const landing = await landingEvidence(brief.landingUrl);
      pack.push(...landing.items);
      landingStatus = landing.status;
    }
    const base = { evidence: toJson(pack), writerVersion: AD_CREATIVE_WRITER_VERSION };

    if (pack.length < MIN_CREATIVE_EVIDENCE) {
      await withTenant(organizationId, (tx) =>
        tx.adCreativeSet.update({
          where: { id: set.id },
          data: {
            ...base,
            status: "insufficient_evidence",
            engine: writer.engine,
            model: "none",
            error: landingStatus ? `Landing page not read: ${landingStatus}` : null,
          },
        }),
      );
      return { status: "insufficient_evidence", evidence: pack.length };
    }

    const contextAds = competitorAds.map((ad, i) => ({
      id: `X${i + 1}`,
      text: [...ad.titles, ...ad.bodies, ...ad.descriptions].join(" / ").slice(0, 800),
    }));
    const raw = await meteredModelCall({
      organizationId,
      jobRunId: ctx.jobRunId,
      storageKey: tenantKey(organizationId, "ad-creatives", `${ctx.jobRunId}.json`),
      call: () =>
        writer.write({
          brandName: set.brand.name,
          platform: brief.platform,
          objective: brief.objective,
          audience: brief.audience,
          offer: brief.offer,
          tone: brief.tone,
          landingUrl: brief.landingUrl,
          evidence: pack.map(({ id, text }) => ({ id, text })),
          competitorAds: contextAds,
          variants: VARIANTS_PER_PLATFORM[brief.platform],
        }),
      usage: (r) => writer.parse(r).usage,
    });
    if (!raw) throw new NonRetryableJobError("Monthly answer-engine call limit reached");

    const verified = verifyAdCreative(
      brief.platform,
      pack,
      contextAds.map((ad) => ad.text),
      writer.parse(raw).variants,
    );
    await withTenant(organizationId, async (tx) => {
      await tx.adCreativeVariant.createMany({
        data: verified.variants.map((variant, position) => ({
          organizationId,
          setId: set.id,
          position,
          angle: variant.angle,
          fields: toJson(variant.fields),
          cta: variant.cta,
          cites: variant.cites,
          flags: toJson(variant.flags),
        })),
      });
      await tx.adCreativeSet.update({
        where: { id: set.id },
        data: {
          ...base,
          status: "ready",
          engine: raw.engine,
          model: raw.model,
          dropped: toJson({ ...verified.dropped, lines_removed: verified.linesRemoved }),
          error: landingStatus ? `Landing page not read: ${landingStatus}` : null,
        },
      });
    });
    return { status: "ready", evidence: pack.length, variants: verified.variants.length, dropped: verified.dropped };
  } catch (error) {
    if (error instanceof NonRetryableJobError || ctx.isFinalAttempt)
      await fail(organizationId, set.id, error instanceof Error ? error.message.slice(0, 300) : "Generation failed");
    throw error;
  }
});
