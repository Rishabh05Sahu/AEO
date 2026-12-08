import { z } from "zod";
import type { CmsHttp } from "./cms-http";

export class WordPressError extends Error {
  override readonly name = "WordPressError";
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status: number | null = null,
  ) {
    super(message);
  }
}

export interface PostFields {
  title: string;
  html: string;
  excerpt: string;
  status: "draft" | "publish" | "future";
  /** Required for "future": when WordPress publishes the post. */
  dateGmt?: Date;
}

const postSchema = z.object({
  id: z.number().int(),
  link: z.string(),
  status: z.string(),
  title: z.object({ raw: z.string().optional(), rendered: z.string() }),
});
export type RemotePost = z.output<typeof postSchema>;

const userSchema = z.object({
  name: z.string(),
  capabilities: z.record(z.string(), z.boolean()).optional(),
});

const ANY_STATUS = "publish,future,draft,pending,private";
/** Tolerated difference between our clock and the site's when looking for a post we created. */
const CLOCK_SKEW_MS = 5 * 60_000;
/** WordPress wants local-looking ISO without the zone for *_gmt fields. */
const gmt = (date: Date) => date.toISOString().slice(0, 19);

/**
 * WordPress REST API v2 with an application password (Basic auth over the site's own URL).
 * Uses ?rest_route= so sites without pretty permalinks work too.
 */
export class WordPressClient {
  constructor(
    private readonly site: { siteUrl: string; username: string; password: string },
    private readonly http: CmsHttp,
  ) {}

  private async call(path: string, query: Record<string, string>, body?: Record<string, unknown>) {
    const url = new URL(`${this.site.siteUrl}/`);
    url.searchParams.set("rest_route", `/wp/v2/${path}`);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    const auth = Buffer.from(`${this.site.username}:${this.site.password}`).toString("base64");
    let response;
    try {
      response = await this.http({
        url: url.toString(),
        method: body ? "POST" : "GET",
        headers: { authorization: `Basic ${auth}`, accept: "application/json", "content-type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (error) {
      throw new WordPressError(`Could not reach ${this.site.siteUrl}: ${(error as Error).message}`, true);
    }
    let json: unknown = null;
    try {
      json = JSON.parse(response.body);
    } catch {
      // Not JSON: reported below by status or shape.
    }
    if (response.status >= 400) {
      const detail = z.object({ code: z.string(), message: z.string() }).safeParse(json);
      const reason = detail.success ? `${detail.data.code}: ${detail.data.message}` : `HTTP ${response.status}`;
      const message =
        response.status === 401 || response.status === 403
          ? `WordPress rejected the credentials or permissions (${reason})`
          : `WordPress returned an error (${reason})`;
      throw new WordPressError(message, response.status >= 500 || response.status === 429, response.status);
    }
    if (json === null) throw new WordPressError(`${this.site.siteUrl} did not answer like a WordPress REST API`, false);
    return json;
  }

  /** The user the application password belongs to; fails unless it can publish posts. */
  async verify(): Promise<{ name: string }> {
    const user = userSchema.safeParse(await this.call("users/me", { context: "edit" }));
    if (!user.success) throw new WordPressError("Unexpected response from WordPress users/me", false);
    if (user.data.capabilities && !user.data.capabilities.publish_posts) {
      throw new WordPressError(`WordPress user ${user.data.name} cannot publish posts`, false);
    }
    return { name: user.data.name };
  }

  /** Posts touched since `since` with exactly this title: how a retry finds a post it already created. */
  async findRecentByTitle(title: string, since: Date): Promise<RemotePost | null> {
    const list = z.array(postSchema).safeParse(
      await this.call("posts", {
        status: ANY_STATUS,
        context: "edit",
        modified_after: new Date(since.getTime() - CLOCK_SKEW_MS).toISOString(),
        per_page: "20",
      }),
    );
    if (!list.success) throw new WordPressError("Unexpected response from WordPress posts", false);
    return list.data.find((post) => post.title.raw === title) ?? null;
  }

  async savePost(id: number | null, fields: PostFields): Promise<RemotePost> {
    const body: Record<string, unknown> = {
      title: fields.title,
      content: fields.html,
      excerpt: fields.excerpt,
      status: fields.status,
    };
    if (fields.dateGmt) body.date_gmt = gmt(fields.dateGmt);
    const post = postSchema.safeParse(await this.call(id ? `posts/${id}` : "posts", { context: "edit" }, body));
    if (!post.success) throw new WordPressError("Unexpected response from WordPress when saving the post", false);
    return post.data;
  }
}
