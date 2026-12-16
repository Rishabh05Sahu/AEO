import { z } from "zod";
import { assertNoUserErrors, type ShopifyClient } from "./client";

const shopSchema = z.object({
  shop: z.object({ name: z.string(), currencyCode: z.string(), primaryDomain: z.object({ url: z.string() }) }),
  blogs: z.object({ nodes: z.array(z.object({ id: z.string(), title: z.string(), handle: z.string() })) }),
});

/** The shop's name, public domain and blogs (articles must be published into one). */
export function shopInfo(client: ShopifyClient) {
  return client.query(
    `query ShopInfo { shop { name currencyCode primaryDomain { url } } blogs(first: 20) { nodes { id title handle } } }`,
    {},
    shopSchema,
  );
}

const articleSchema = z.object({
  id: z.string(),
  handle: z.string(),
  isPublished: z.boolean(),
  publishedAt: z.string().nullable().optional(),
  blog: z.object({ handle: z.string() }),
});
const userErrors = z.array(z.object({ field: z.array(z.string()).nullable().optional(), message: z.string() }));
export type ShopifyArticle = z.output<typeof articleSchema>;

export interface ArticleFields {
  title: string;
  html: string;
  summary: string;
  authorName: string;
  /** false = hidden draft; true = visible now, or at publishDate when it is in the future. */
  isPublished: boolean;
  publishDate?: Date;
}

const ARTICLE = "id handle isPublished publishedAt blog { handle }";

export async function createArticle(client: ShopifyClient, blogId: string, fields: ArticleFields) {
  const result = await client.query(
    `mutation CreateArticle($article: ArticleCreateInput!) { articleCreate(article: $article) { article { ${ARTICLE} } userErrors { field message } } }`,
    {
      article: {
        blogId,
        title: fields.title,
        body: fields.html,
        summary: fields.summary || null,
        author: { name: fields.authorName },
        isPublished: fields.isPublished,
        ...(fields.publishDate ? { publishDate: fields.publishDate.toISOString() } : {}),
      },
    },
    z.object({ articleCreate: z.object({ article: articleSchema.nullable(), userErrors }) }),
  );
  assertNoUserErrors(result.articleCreate.userErrors, "create the article");
  return result.articleCreate.article!;
}

export async function updateArticle(client: ShopifyClient, id: string, fields: ArticleFields) {
  const result = await client.query(
    `mutation UpdateArticle($id: ID!, $article: ArticleUpdateInput!) { articleUpdate(id: $id, article: $article) { article { ${ARTICLE} } userErrors { field message } } }`,
    {
      id,
      article: {
        title: fields.title,
        body: fields.html,
        summary: fields.summary || null,
        isPublished: fields.isPublished,
        ...(fields.publishDate ? { publishDate: fields.publishDate.toISOString() } : {}),
      },
    },
    z.object({ articleUpdate: z.object({ article: articleSchema.nullable(), userErrors }) }),
  );
  assertNoUserErrors(result.articleUpdate.userErrors, "update the article");
  return result.articleUpdate.article!;
}

/** Articles with this exact title updated since `since` (how a retry finds one it already created). */
export async function findRecentArticle(client: ShopifyClient, title: string, since: Date) {
  const result = await client.query(
    `query RecentArticles($query: String!) { articles(first: 10, query: $query, sortKey: UPDATED_AT, reverse: true) { nodes { ${ARTICLE} title updatedAt } } }`,
    { query: `updated_at:>='${new Date(since.getTime() - 5 * 60_000).toISOString()}'` },
    z.object({
      articles: z.object({ nodes: z.array(articleSchema.extend({ title: z.string(), updatedAt: z.string() })) }),
    }),
  );
  return result.articles.nodes.find((a) => a.title === title) ?? null;
}

const productPage = z.object({
  products: z.object({
    nodes: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        handle: z.string(),
        status: z.string(),
        onlineStoreUrl: z.string().nullable(),
        description: z.string(),
        updatedAt: z.string(),
        priceRangeV2: z.object({
          minVariantPrice: z.object({ amount: z.string(), currencyCode: z.string() }),
          maxVariantPrice: z.object({ amount: z.string() }),
        }),
        // C2.5: the first variant, for add-to-cart links (older fixtures may omit it).
        variants: z
          .object({ nodes: z.array(z.object({ id: z.string(), availableForSale: z.boolean() })) })
          .default({ nodes: [] }),
      }),
    ),
    pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
  }),
});
export type ShopifyProduct = z.output<typeof productPage>["products"]["nodes"][number];

export function productsPage(client: ShopifyClient, after: string | null) {
  return client.query(
    `query Products($after: String) { products(first: 100, after: $after, sortKey: ID) { nodes { id title handle status onlineStoreUrl description updatedAt priceRangeV2 { minVariantPrice { amount currencyCode } maxVariantPrice { amount } } variants(first: 1) { nodes { id availableForSale } } } pageInfo { hasNextPage endCursor } } }`,
    { after },
    productPage,
  );
}
