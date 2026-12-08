import { getContentWriter } from "@acknowleg/answer-engines";
import { secretsConfigured } from "@acknowleg/core/secrets";
import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { z } from "zod";
import { requireBrand } from "../brands/brand.service";
import { CONNECTION_FIELDS } from "./cms/connection.service";
import { shopifyAppConfig } from "./cms/shopify/oauth";
import { requireDocument } from "./document.service";
import type { ContentScore } from "./score";
import type { ContentFlag } from "./verify-numbers";
import { briefQuestions, parseBrief, parseEvidence } from "./versions";

const scoreOf = (value: unknown) => value as ContentScore;
const flagsOf = (value: unknown) =>
  z.array(z.object({ excerpt: z.string(), numbers: z.array(z.string()) })).parse(value) as ContentFlag[];

/** The brand's documents with their latest score and last publication, plus CMS connections. */
export async function listContentDocuments(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [documents, connections, prompts, competitors] = await Promise.all([
      tx.contentDocument.findMany({
        where: { brandId },
        orderBy: { updatedAt: "desc" },
        take: 200,
        include: {
          versions: { orderBy: { number: "desc" }, take: 1, select: { number: true, score: true, createdAt: true } },
          publications: {
            where: { status: "succeeded" },
            orderBy: { completedAt: "desc" },
            take: 1,
            select: { remoteUrl: true, remoteStatus: true, completedAt: true },
          },
        },
      }),
      tx.cmsConnection.findMany({ where: { brandId }, orderBy: { createdAt: "asc" }, select: CONNECTION_FIELDS }),
      tx.prompt.findMany({
        where: { brandId, isActive: true },
        orderBy: { createdAt: "asc" },
        select: { id: true, text: true },
      }),
      tx.competitor.findMany({ where: { brandId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    ]);
    return {
      writerAvailable: getContentWriter() !== null,
      secretsConfigured: secretsConfigured(),
      shopifyAvailable: shopifyAppConfig() !== null,
      catalogProducts: await tx.catalogProduct.count({ where: { brandId } }),
      connections,
      prompts,
      competitors,
      documents: documents.map((d) => ({
        id: d.id,
        type: d.type,
        title: d.title,
        status: d.status,
        generationStatus: d.generationStatus,
        updatedAt: d.updatedAt,
        latest: d.versions[0] ? { number: d.versions[0].number, score: scoreOf(d.versions[0].score).score } : null,
        published: d.publications[0] ?? null,
      })),
    };
  });
}

/** One document: brief, versions (newest first), reviews, publications and usable connections. */
export async function getContentDocument(ctx: TenantContext, brandId: string, documentId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    const { document } = await requireDocument(tx, ctx, brandId, documentId);
    const brief = parseBrief(document.brief);
    const [versions, reviews, publications, connections, competitor, questions] = await Promise.all([
      tx.contentVersion.findMany({ where: { documentId }, orderBy: { number: "desc" }, take: 50 }),
      tx.contentReview.findMany({
        where: { documentId },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: { version: { select: { number: true } } },
      }),
      tx.contentPublication.findMany({
        where: { documentId },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: { version: { select: { number: true } }, connection: { select: { siteUrl: true } } },
      }),
      tx.cmsConnection.findMany({ where: { brandId, status: "ok" }, select: CONNECTION_FIELDS }),
      document.competitorId
        ? tx.competitor.findFirst({ where: { id: document.competitorId }, select: { id: true, name: true } })
        : null,
      briefQuestions(tx, document.brandId, brief),
    ]);
    const users = await tx.user.findMany({
      where: {
        id: {
          in: [
            ...reviews.flatMap((r) => [r.requestedById, r.decidedById]),
            ...versions.map((v) => v.createdById),
          ].filter((id): id is string => Boolean(id)),
        },
      },
      select: { id: true, name: true },
    });
    const nameOf = (id: string | null) => (id ? (users.find((u) => u.id === id)?.name ?? "Former member") : null);
    return {
      writerAvailable: getContentWriter() !== null,
      document: { ...document, brief, evidence: parseEvidence(document.evidence) },
      competitor,
      questions,
      connections,
      versions: versions.map((v) => ({
        ...v,
        score: scoreOf(v.score),
        flags: flagsOf(v.flags),
        author: nameOf(v.createdById),
      })),
      reviews: reviews.map((r) => ({ ...r, requestedBy: nameOf(r.requestedById), decidedBy: nameOf(r.decidedById) })),
      publications,
    };
  });
}
