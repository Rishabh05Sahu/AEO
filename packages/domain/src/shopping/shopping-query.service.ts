import { withTenant } from "@acknowleg/db";
import { assertPermission, type TenantContext } from "@acknowleg/tenancy";
import { requireBrand } from "../brands/brand.service";
import { HEALTH_RULES_VERSION, productHealth, type HealthIssue } from "./health";
import { PRODUCT_RULES_VERSION } from "./match";

const DAY = 86_400_000;
export const SHOPPING_PERIODS = [30, 90] as const;
const MAX_LISTED = 500;

/** The Shopping tab: catalog, product visibility in AI answers, price accuracy and listing health. */
export async function getShopping(ctx: TenantContext, brandId: string, options: { days?: number } = {}) {
  assertPermission(ctx, "visibility:read");
  const days = SHOPPING_PERIODS.find((p) => p === options.days) ?? 30;
  const since = new Date(Date.now() - days * DAY);
  return withTenant(ctx.organizationId, async (tx) => {
    await requireBrand(tx, ctx, brandId);
    const [stores, products, answers, mentions] = await Promise.all([
      tx.cmsConnection.findMany({
        where: { brandId, kind: "shopify" },
        select: { id: true, siteUrl: true, username: true, secret: true, _count: { select: { products: true } } },
      }),
      tx.catalogProduct.findMany({
        where: { brandId },
        orderBy: [{ status: "asc" }, { title: "asc" }],
        take: MAX_LISTED,
        select: {
          id: true,
          title: true,
          status: true,
          url: true,
          description: true,
          priceMin: true,
          priceMax: true,
          currency: true,
          syncedAt: true,
        },
      }),
      tx.answerSnapshot.findMany({
        where: { brandId, collectedAt: { gte: since } },
        select: { id: true, engine: true },
      }),
      tx.productMention.findMany({
        where: { brandId, snapshot: { collectedAt: { gte: since } } },
        select: {
          productId: true,
          position: true,
          cited: true,
          prompted: true,
          unrecognized: true,
          priceStatus: true,
          statedPrice: true,
          statedCurrency: true,
          excerpt: true,
          snapshot: {
            select: {
              id: true,
              engine: true,
              collectedAt: true,
              promptRun: { select: { prompt: { select: { text: true } } } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    // products-v2: a product "appears" only unprompted and recognised; echoes and "cannot find" are kept apart.
    const known = mentions.filter((m) => !m.unrecognized);
    const organic = known.filter((m) => !m.prompted);
    const byProduct = new Map<string, typeof mentions>();
    for (const m of mentions) byProduct.set(m.productId, [...(byProduct.get(m.productId) ?? []), m]);
    const engines = [...new Set(answers.map((a) => a.engine))].sort();
    const rows = products.map((p) => {
      const found = byProduct.get(p.id) ?? [];
      const recognized = found.filter((m) => !m.unrecognized);
      const unprompted = recognized.filter((m) => !m.prompted);
      const asked = found.filter((m) => m.prompted);
      const mismatches = recognized.filter((m) => m.priceStatus === "mismatch").length;
      const issues: HealthIssue[] = productHealth({
        title: p.title,
        status: p.status,
        url: p.url,
        description: p.description,
        priceMin: p.priceMin === null ? null : Number(p.priceMin),
        priceMismatches: mismatches,
      });
      return {
        id: p.id,
        title: p.title,
        status: p.status,
        url: p.url,
        price:
          p.priceMin === null
            ? null
            : { min: p.priceMin.toFixed(2), max: p.priceMax?.toFixed(2) ?? null, currency: p.currency },
        answers: new Set(unprompted.map((m) => m.snapshot.id)).size,
        engines: [...new Set(unprompted.map((m) => m.snapshot.engine))].sort(),
        cited: recognized.filter((m) => m.cited).length,
        bestPosition: unprompted.length ? Math.min(...unprompted.map((m) => m.position)) : null,
        askedAbout: new Set(asked.map((m) => m.snapshot.id)).size,
        recognizedWhenAsked: new Set(asked.filter((m) => !m.unrecognized).map((m) => m.snapshot.id)).size,
        priceChecked: recognized.filter((m) => m.priceStatus === "match" || m.priceStatus === "mismatch").length,
        mismatches,
        issues,
      };
    });
    const active = rows.filter((r) => r.status === "active");
    return {
      days,
      engines,
      rules: { products: PRODUCT_RULES_VERSION, health: HEALTH_RULES_VERSION },
      stores: stores.map((s) => ({
        id: s.id,
        siteUrl: s.siteUrl,
        name: s.username,
        connected: s.secret !== null,
        products: s._count.products,
      })),
      summary: {
        products: rows.length,
        active: active.length,
        answers: answers.length,
        mentionedProducts: active.filter((r) => r.answers > 0).length,
        answersWithProducts: new Set(organic.map((m) => m.snapshot.id)).size,
        askedAbout: new Set(mentions.filter((m) => m.prompted).map((m) => m.snapshot.id)).size,
        notRecognized: new Set(mentions.filter((m) => m.unrecognized).map((m) => m.snapshot.id)).size,
        priceChecks: known.filter((m) => m.priceStatus === "match" || m.priceStatus === "mismatch").length,
        priceMismatches: known.filter((m) => m.priceStatus === "mismatch").length,
        withIssues: active.filter((r) => r.issues.length > 0).length,
      },
      products: rows.sort((a, b) => b.answers - a.answers || b.issues.length - a.issues.length),
      priceIssues: known
        .filter((m) => m.priceStatus === "mismatch")
        .slice(0, 20)
        .map((m) => {
          const product = products.find((p) => p.id === m.productId)!;
          return {
            snapshotId: m.snapshot.id,
            engine: m.snapshot.engine,
            collectedAt: m.snapshot.collectedAt,
            prompt: m.snapshot.promptRun.prompt.text,
            product: product.title,
            stated: `${m.statedCurrency ?? ""} ${m.statedPrice?.toFixed(2) ?? ""}`.trim(),
            catalog:
              product.priceMin === null
                ? "—"
                : `${product.currency ?? ""} ${product.priceMin.toFixed(2)}${product.priceMax && !product.priceMax.equals(product.priceMin) ? `–${product.priceMax.toFixed(2)}` : ""}`.trim(),
            excerpt: m.excerpt,
          };
        }),
    };
  });
}
