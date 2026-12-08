import { conflict, isUuid, notFound, validationFailed } from "@acknowleg/core";
import { withTenant, type Tx } from "@acknowleg/db";
import { enqueueJob, type JobQueue } from "@acknowleg/jobs";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { recordAudit } from "../../audit";
import { requireBrand } from "../../brands/brand.service";
import { parseInput } from "../../shared/parse-input";
import { addWatchedPageSchema, CHECK_INTERVAL_MS, checkPageJob } from "./watched-page.schema";

/** Watched pages per organization: each is fetched daily. */
export const MAX_WATCHED_PAGES = 30;
const DEDUPE_WINDOW_MS = 60_000;

/** True when the host is the competitor's domain or one of its subdomains. */
export function isCompetitorHost(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  const d = domain.toLowerCase();
  return h === d || h.endsWith(`.${d}`);
}

async function queueCheck(queue: JobQueue, organizationId: string, pageId: string, userId: string) {
  const bucket = Math.floor(Date.now() / DEDUPE_WINDOW_MS);
  return enqueueJob(
    queue,
    checkPageJob,
    { pageId },
    { organizationId, createdById: userId, idempotencyKey: `${pageId}:${bucket}` },
  );
}

/** Starts watching a competitor URL (on that competitor's domain) and checks it right away. */
export async function addWatchedPage(ctx: TenantContext, queue: JobQueue, brandId: string, input: unknown) {
  assertPermission(ctx, "brand:write");
  const data = parseInput(addWatchedPageSchema, input);
  const page = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const competitor = await tx.competitor.findFirst({ where: { id: data.competitorId, brandId } });
    if (!competitor) throw notFound("Competitor");
    if (!competitor.domain)
      throw validationFailed("Add the competitor's domain first: only its own pages can be watched");
    const url = new URL(data.url);
    url.hash = "";
    if (!isCompetitorHost(url.hostname, competitor.domain)) {
      throw validationFailed(`The page must be on ${competitor.domain}`);
    }
    const count = await tx.competitorPage.count({ where: { organizationId: ctx.organizationId } });
    if (count >= MAX_WATCHED_PAGES)
      throw conflict(`Your organization already watches the maximum of ${MAX_WATCHED_PAGES} pages`);
    if (await tx.competitorPage.findFirst({ where: { competitorId: competitor.id, url: url.toString() } })) {
      throw conflict("This page is already watched");
    }
    const created = await tx.competitorPage.create({
      data: {
        organizationId: ctx.organizationId,
        brandId,
        competitorId: competitor.id,
        url: url.toString(),
        kind: data.kind,
        nextCheckAt: new Date(Date.now() + CHECK_INTERVAL_MS),
      },
    });
    await recordAudit(tx, ctx, {
      action: "competitor.page_watched",
      targetType: "competitor_page",
      targetId: created.id,
      metadata: { url: created.url },
    });
    return created;
  });
  await queueCheck(queue, ctx.organizationId, page.id, ctx.userId);
  return page;
}

async function requirePage(tx: Tx, brandId: string, pageId: string) {
  const page = isUuid(pageId) ? await tx.competitorPage.findFirst({ where: { id: pageId, brandId } }) : null;
  if (!page) throw notFound("Watched page");
  return page;
}

export async function listWatchedPages(ctx: TenantContext, brandId: string) {
  assertPermission(ctx, "brand:read");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    return tx.competitorPage.findMany({
      where: { brandId },
      orderBy: [{ competitor: { name: "asc" } }, { kind: "asc" }],
      include: { competitor: { select: { name: true } }, _count: { select: { changes: true } } },
    });
  });
}

/** Checks a watched page now, outside the daily schedule. */
export async function requestPageCheck(ctx: TenantContext, queue: JobQueue, brandId: string, pageId: string) {
  assertPermission(ctx, "brand:write");
  const page = await withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    return requirePage(tx, brandId, pageId);
  });
  if (!page.isActive) throw validationFailed("Resume watching this page first");
  return queueCheck(queue, ctx.organizationId, page.id, ctx.userId);
}

/** Pauses or resumes a watched page; snapshots and changes are kept either way. */
export async function setWatchedPageActive(ctx: TenantContext, brandId: string, pageId: string, isActive: boolean) {
  assertPermission(ctx, "brand:write");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    await requirePage(tx, brandId, pageId);
    const page = await tx.competitorPage.update({ where: { id: pageId }, data: { isActive } });
    await recordAudit(tx, ctx, {
      action: isActive ? "competitor.page_resumed" : "competitor.page_paused",
      targetType: "competitor_page",
      targetId: pageId,
    });
    return page;
  });
}

/** Stops watching a page. Only allowed before any change was recorded: changes are evidence. */
export async function removeWatchedPage(ctx: TenantContext, brandId: string, pageId: string) {
  assertPermission(ctx, "brand:write");
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const page = await requirePage(tx, brandId, pageId);
    if (await tx.competitorPageChange.count({ where: { pageId } })) {
      throw conflict("This page has recorded changes; pause it instead to keep the evidence");
    }
    await tx.competitorPage.delete({ where: { id: pageId } });
    await recordAudit(tx, ctx, {
      action: "competitor.page_removed",
      targetType: "competitor_page",
      targetId: pageId,
      metadata: { url: page.url },
    });
  });
}
