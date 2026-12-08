import type { CmsHttp } from "@acknowleg/domain/content";

interface Post {
  id: number;
  title: string;
  content: string;
  excerpt: string;
  status: string;
  date_gmt: string | null;
  modified: Date;
}

/**
 * An in-memory WordPress REST API (users/me, posts list/create/update) with Basic auth, enough
 * to exercise publishing. `failAfterNextWrite` simulates a connection lost after WordPress saved
 * the post but before the response arrived.
 */
export function fakeWordPress(options: { username: string; password: string }) {
  const posts: Post[] = [];
  let nextId = 100;
  const state = { failAfterNextWrite: false, requests: 0 };

  const http: CmsHttp = (request) => {
    state.requests += 1;
    const url = new URL(request.url);
    const route = url.searchParams.get("rest_route") ?? "";
    const expected = `Basic ${Buffer.from(`${options.username}:${options.password}`).toString("base64")}`;
    const reply = (status: number, body: unknown) => Promise.resolve({ status, body: JSON.stringify(body) });
    if (request.headers.authorization !== expected) {
      return reply(401, {
        code: "incorrect_password",
        message: "The provided password is an invalid application password.",
      });
    }
    const view = (p: Post) => ({
      id: p.id,
      link: `https://blog.example/?p=${p.id}`,
      status: p.status,
      title: { raw: p.title, rendered: p.title },
    });
    if (route === "/wp/v2/users/me") return reply(200, { name: "Editor", capabilities: { publish_posts: true } });
    if (route === "/wp/v2/posts" && request.method === "GET") {
      const after = new Date(url.searchParams.get("modified_after") ?? 0);
      return reply(200, posts.filter((p) => p.modified >= after).map(view));
    }
    const match = /^\/wp\/v2\/posts(?:\/(\d+))?$/.exec(route);
    if (match && request.method === "POST") {
      const body = JSON.parse(request.body ?? "{}") as Record<string, string>;
      let post = match[1] ? posts.find((p) => p.id === Number(match[1])) : undefined;
      if (match[1] && !post) return reply(404, { code: "rest_post_invalid_id", message: "Invalid post ID." });
      if (!post) {
        post = {
          id: nextId++,
          title: "",
          content: "",
          excerpt: "",
          status: "draft",
          date_gmt: null,
          modified: new Date(),
        };
        posts.push(post);
      }
      Object.assign(post, {
        title: body.title,
        content: body.content,
        excerpt: body.excerpt,
        status: body.status,
        date_gmt: body.date_gmt ?? null,
        modified: new Date(),
      });
      if (state.failAfterNextWrite) {
        state.failAfterNextWrite = false;
        return Promise.reject(new Error("socket hang up"));
      }
      return reply(match[1] ? 200 : 201, view(post));
    }
    return reply(404, { code: "rest_no_route", message: "No route was found." });
  };
  return { http, posts, state };
}
