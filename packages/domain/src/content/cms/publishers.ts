import { decryptSecret } from "@acknowleg/core/secrets";
import { z } from "zod";
import { secretContext } from "./connection.service";
import { cmsHttp } from "./default-http";
import { ShopifyError, type ShopifyClient } from "./shopify/client";
import { createArticle, findRecentArticle, updateArticle } from "./shopify/shop-queries";
import { shopifyClientFor } from "./shopify/token-store";
import { WordPressClient, WordPressError } from "./wordpress";

/** What every CMS gets from a publication. */
export interface PublishFields {
  title: string;
  html: string;
  summary: string;
  authorName: string;
  mode: "draft" | "publish" | "schedule";
  scheduledFor: Date | null;
}

export interface PublishedPost {
  ref: string;
  link: string;
  status: string;
}

/**
 * One CMS behind the publish job's idempotency rules: update a known post (null when it was
 * deleted on the CMS), find a post a crashed attempt created, or create one.
 */
export interface Publisher {
  update(ref: string, fields: PublishFields): Promise<PublishedPost | null>;
  findRecent(title: string, since: Date): Promise<string | null>;
  create(fields: PublishFields): Promise<PublishedPost>;
}

export class PublishError extends Error {
  override readonly name = "PublishError";
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

const WP_STATUS = { draft: "draft", publish: "publish", schedule: "future" } as const;

function wordpress(connection: { siteUrl: string; username: string }, password: string): Publisher {
  const client = new WordPressClient(
    { siteUrl: connection.siteUrl, username: connection.username, password },
    cmsHttp(),
  );
  const fields = (f: PublishFields) => ({
    title: f.title,
    html: f.html,
    excerpt: f.summary,
    status: WP_STATUS[f.mode],
    dateGmt: f.scheduledFor ?? undefined,
  });
  const toPost = (p: { id: number; link: string; status: string }) => ({
    ref: String(p.id),
    link: p.link,
    status: p.status,
  });
  return {
    update: (ref, f) =>
      client.savePost(Number(ref), fields(f)).then(toPost, (error: unknown) => {
        if (error instanceof WordPressError && (error.status === 404 || error.status === 410)) return null;
        throw error;
      }),
    findRecent: async (title, since) => {
      const post = await client.findRecentByTitle(title, since);
      return post ? String(post.id) : null;
    },
    create: async (f) => toPost(await client.savePost(null, fields(f))),
  };
}

const shopifyConfig = z.object({ blogId: z.string(), primaryDomain: z.string() });

function shopify(
  organizationId: string,
  connection: { id: string; siteUrl: string; secret: string | null; config: unknown },
): Publisher {
  const config = shopifyConfig.parse(connection.config);
  let pending: Promise<ShopifyClient> | undefined;
  const client = () => (pending ??= shopifyClientFor(organizationId, connection));
  const fields = (f: PublishFields) => ({
    title: f.title,
    html: f.html,
    summary: f.summary,
    authorName: f.authorName,
    isPublished: f.mode !== "draft",
    publishDate: f.mode === "schedule" ? (f.scheduledFor ?? undefined) : undefined,
  });
  const toPost = (a: {
    id: string;
    handle: string;
    isPublished: boolean;
    publishedAt?: string | null;
    blog: { handle: string };
  }) => ({
    ref: a.id,
    link: `${config.primaryDomain.replace(/\/$/, "")}/blogs/${a.blog.handle}/${a.handle}`,
    status: !a.isPublished
      ? "draft"
      : a.publishedAt && new Date(a.publishedAt) > new Date()
        ? "scheduled"
        : "published",
  });
  return {
    update: (ref, f) =>
      client()
        .then((c) => updateArticle(c, ref, fields(f)))
        .then(toPost, (error: unknown) => {
          if (error instanceof ShopifyError && error.notFound) return null;
          throw error;
        }),
    findRecent: async (title, since) => (await findRecentArticle(await client(), title, since))?.id ?? null,
    create: async (f) => toPost(await createArticle(await client(), config.blogId, fields(f))),
  };
}

/** The publisher for a connection, with its decrypted credential. */
export function publisherFor(
  organizationId: string,
  connection: { id: string; kind: string; siteUrl: string; username: string; secret: string | null; config: unknown },
): Publisher {
  if (!connection.secret) throw new PublishError("The connection was disconnected", false);
  if (connection.kind === "shopify") return shopify(organizationId, connection);
  return wordpress(connection, decryptSecret(connection.secret, secretContext(organizationId)));
}

/** Whether a failure may be retried automatically. */
export const isRetryable = (error: unknown) =>
  error instanceof WordPressError || error instanceof ShopifyError || error instanceof PublishError
    ? error.retryable
    : true;
