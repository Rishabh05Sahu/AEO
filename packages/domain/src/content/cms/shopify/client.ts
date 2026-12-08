import { z } from "zod";
import type { CmsHttp } from "../cms-http";

/** A supported, stable Admin API version (Shopify supports each for 12 months). */
export const SHOPIFY_API_VERSION = "2026-07";

export class ShopifyError extends Error {
  override readonly name = "ShopifyError";
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly notFound = false,
  ) {
    super(message);
  }
}

const envelope = z.object({
  data: z.unknown().optional(),
  errors: z.union([z.array(z.object({ message: z.string() })), z.string()]).optional(),
});

/** Admin GraphQL API for one shop with its offline token. */
export class ShopifyClient {
  constructor(
    private readonly shop: string,
    private readonly token: string,
    private readonly http: CmsHttp,
  ) {}

  async query<T>(query: string, variables: Record<string, unknown>, schema: z.ZodType<T>): Promise<T> {
    let response;
    try {
      response = await this.http({
        url: `https://${this.shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          "x-shopify-access-token": this.token,
        },
        body: JSON.stringify({ query, variables }),
      });
    } catch (error) {
      throw new ShopifyError(`Could not reach ${this.shop}: ${(error as Error).message}`, true);
    }
    if (response.status === 401 || response.status === 403) {
      throw new ShopifyError(
        `Shopify refused the request (HTTP ${response.status}: ${response.body.slice(0, 200)}); reconnect the store`,
        false,
      );
    }
    if (response.status === 429 || response.status >= 500)
      throw new ShopifyError(`Shopify returned HTTP ${response.status}`, true);
    let json: unknown = null;
    try {
      json = JSON.parse(response.body);
    } catch {
      // Reported below.
    }
    const parsed = envelope.safeParse(json);
    if (!parsed.success) throw new ShopifyError(`Unexpected response from Shopify (HTTP ${response.status})`, false);
    if (parsed.data.errors) {
      const text =
        typeof parsed.data.errors === "string"
          ? parsed.data.errors
          : parsed.data.errors.map((e) => e.message).join("; ");
      throw new ShopifyError(`Shopify: ${text}`, /throttled/i.test(text));
    }
    const data = schema.safeParse(parsed.data.data);
    if (!data.success) throw new ShopifyError("Unexpected data from Shopify", false);
    return data.data;
  }
}

/** Mutations report problems as userErrors rather than HTTP errors. */
export function assertNoUserErrors(errors: { field?: string[] | null; message: string }[], action: string) {
  if (errors.length === 0) return;
  const text = errors.map((e) => (e.field?.length ? `${e.field.join(".")}: ${e.message}` : e.message)).join("; ");
  throw new ShopifyError(`Shopify could not ${action}: ${text}`, false, /not found|does not exist/i.test(text));
}
