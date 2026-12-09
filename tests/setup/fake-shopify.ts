import type { CmsHttp } from "@statwide/domain/content";

interface Article {
  id: string;
  title: string;
  body: string;
  isPublished: boolean;
  publishDate: string | null;
  updatedAt: Date;
}

/**
 * An in-memory Shopify shop: the OAuth token endpoint and the Admin GraphQL operations the
 * integration uses (shop info, articles, products with cursor pagination), with token checks.
 * Like Shopify since 2026 it only issues expiring offline tokens (`expiring=1`, form-encoded):
 * access tokens expire after `expires_in` and refresh tokens rotate on every refresh.
 */
export interface FakeOrder {
  id: string;
  name: string;
  createdAt: string;
  cancelledAt?: string | null;
  test?: boolean;
  totalPriceSet: { shopMoney: { amount: string; currencyCode: string } };
  customerJourneySummary: Record<string, unknown> | null;
}

export function fakeShopify(
  shop: string,
  options: { products?: number; blogs?: number; orders?: FakeOrder[]; grantOrders?: boolean } = {},
) {
  const name = shop.split(".")[0];
  let generation = 0;
  let token = "";
  let refreshToken = "";
  let accessValid = true;
  const refreshes: string[] = [];
  const issue = () => {
    generation += 1;
    token = `shpat_${name}_${generation}_token`;
    refreshToken = `shprt_${name}_${generation}_refresh`;
    accessValid = true;
    return {
      access_token: token,
      scope: options.grantOrders === false ? "write_content,read_products" : "write_content,read_products,read_orders",
      expires_in: 3600,
      refresh_token: refreshToken,
      refresh_token_expires_in: 7776000,
    };
  };
  const articles: Article[] = [];
  const products = Array.from({ length: options.products ?? 0 }, (_, i) => ({
    id: `gid://shopify/Product/${1000 + i}`,
    title: `Product ${i}`,
    handle: `product-${i}`,
    status: "ACTIVE",
    onlineStoreUrl: `https://${shop}/products/product-${i}`,
    description: `Description ${i}`,
    updatedAt: "2026-11-30T10:00:00Z",
    priceRangeV2: {
      minVariantPrice: { amount: `${10 + i}.00`, currencyCode: "USD" },
      maxVariantPrice: { amount: `${20 + i}.00` },
    },
  }));
  let nextId = 1;
  const ordersQueries: string[] = [];
  const view = (a: Article) => ({
    id: a.id,
    handle: a.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    isPublished: a.isPublished,
    publishedAt: a.isPublished ? (a.publishDate ?? "2026-12-01T00:00:00Z") : null,
    blog: { handle: "news" },
    title: a.title,
    updatedAt: a.updatedAt.toISOString(),
  });
  const json = (status: number, body: unknown) => Promise.resolve({ status, body: JSON.stringify(body) });

  const http: CmsHttp = (request) => {
    const url = new URL(request.url);
    if (url.hostname !== shop) return Promise.reject(new Error("unknown host"));
    if (url.pathname === "/admin/oauth/access_token") {
      if (request.headers["content-type"] !== "application/x-www-form-urlencoded")
        return json(400, { error: "invalid_request" });
      const body = new URLSearchParams(request.body ?? "");
      if (body.get("grant_type") === "refresh_token") {
        refreshes.push(body.get("refresh_token") ?? "");
        return body.get("refresh_token") === refreshToken
          ? json(200, issue())
          : json(401, { error: "invalid_request" });
      }
      if (body.get("expiring") !== "1")
        return json(200, { access_token: "shpat_non_expiring", scope: "write_content" });
      return body.get("code") === "good-code" ? json(200, issue()) : json(400, { error: "invalid_request" });
    }
    if (!accessValid || request.headers["x-shopify-access-token"] !== token)
      return json(401, { errors: "Invalid API key or access token" });
    const { query, variables } = JSON.parse(request.body ?? "{}") as {
      query: string;
      variables: Record<string, unknown>;
    };
    if (query.includes("ShopInfo")) {
      return json(200, {
        data: {
          shop: { name: "Acme Store", currencyCode: "USD", primaryDomain: { url: "https://shop.acme.example" } },
          blogs: { nodes: options.blogs === 0 ? [] : [{ id: "gid://shopify/Blog/1", title: "News", handle: "news" }] },
        },
      });
    }
    if (query.includes("CreateArticle")) {
      const input = variables.article as { title: string; body: string; isPublished: boolean; publishDate?: string };
      const article = {
        id: `gid://shopify/Article/${nextId++}`,
        title: input.title,
        body: input.body,
        isPublished: input.isPublished,
        publishDate: input.publishDate ?? null,
        updatedAt: new Date(),
      };
      articles.push(article);
      return json(200, { data: { articleCreate: { article: view(article), userErrors: [] } } });
    }
    if (query.includes("UpdateArticle")) {
      const article = articles.find((a) => a.id === variables.id);
      if (!article)
        return json(200, {
          data: {
            articleUpdate: { article: null, userErrors: [{ field: ["id"], message: "Article does not exist" }] },
          },
        });
      const input = variables.article as { title: string; body: string; isPublished: boolean; publishDate?: string };
      Object.assign(article, {
        title: input.title,
        body: input.body,
        isPublished: input.isPublished,
        publishDate: input.publishDate ?? null,
        updatedAt: new Date(),
      });
      return json(200, { data: { articleUpdate: { article: view(article), userErrors: [] } } });
    }
    if (query.includes("RecentArticles")) return json(200, { data: { articles: { nodes: articles.map(view) } } });
    if (query.includes("query Orders")) {
      const all = options.orders ?? [];
      const start = variables.after ? Number(variables.after) : 0;
      const page = all.slice(start, start + 100);
      const end = start + page.length;
      ordersQueries.push(String(variables.q));
      return json(200, {
        data: { orders: { nodes: page, pageInfo: { hasNextPage: end < all.length, endCursor: String(end) } } },
      });
    }
    if (query.includes("Products")) {
      const start = variables.after ? Number(variables.after) : 0;
      const page = products.slice(start, start + 100);
      const end = start + page.length;
      return json(200, {
        data: { products: { nodes: page, pageInfo: { hasNextPage: end < products.length, endCursor: String(end) } } },
      });
    }
    return json(200, { errors: [{ message: "Unknown operation" }] });
  };
  return {
    http,
    get token() {
      return token;
    },
    get refreshToken() {
      return refreshToken;
    },
    /** Refresh tokens presented so far, in order. */
    refreshes,
    /** The current access token stops working (as after its hour). */
    expireAccessToken: () => {
      accessValid = false;
    },
    /** Shopify revokes the refresh token (e.g. the merchant uninstalled). */
    revokeRefreshToken: () => {
      refreshToken = "revoked";
    },
    articles,
    products,
    /** The `query` filter of each orders request (e.g. "created_at:>=2026-10-10"). */
    ordersQueries,
  };
}
