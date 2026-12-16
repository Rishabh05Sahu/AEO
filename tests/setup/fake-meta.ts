import type { CmsHttp } from "@statwide/domain/content";

/**
 * In-memory Meta Graph API (v-any) for the calls the Meta integration makes: OAuth code and
 * long-lived token exchange, /me and permissions, ad accounts, pages (with page tokens), campaign
 * insights, campaigns and budget updates, Conversions API events, page subscriptions, Lead Ads
 * leads and customer-list audiences. Tokens arrive only in the Authorization header.
 */
export function fakeMeta(options: { appId: string; appSecret: string; scopes?: string[] }) {
  const scopes = options.scopes ?? [
    "ads_read",
    "ads_management",
    "business_management",
    "leads_retrieval",
    "pages_show_list",
    "pages_read_engagement",
    "pages_manage_metadata",
  ];
  const USER = "EAAuser-long-lived-token-0001";
  const PAGE = "EAApage-token-0001";
  let userValid = true;
  const state = {
    adAccounts: [{ id: "act_111", name: "Snitch India", currency: "INR", account_status: 1 }],
    pages: [{ id: "555", name: "Snitch Page" }],
    insights: [] as Record<string, unknown>[],
    campaigns: [
      { id: "c1", name: "Prospecting", daily_budget: "100000" },
      { id: "c2", name: "Adset budgets" },
    ],
    budgetUpdates: [] as { id: string; daily_budget: string }[],
    events: [] as { pixel: string; body: Record<string, unknown> }[],
    subscriptions: [] as string[],
    leads: new Map<string, Record<string, unknown>>(),
    audiences: [] as { id: string; name: string; rule?: unknown }[],
    replaced: [] as { audience: string; rows: number; session: Record<string, unknown> }[],
    urls: [] as string[],
  };
  const reply = (status: number, body: unknown) => Promise.resolve({ status, body: JSON.stringify(body) });
  const error = (status: number, code: number, message: string) => reply(status, { error: { message, code } });

  const http: CmsHttp = (request) => {
    const url = new URL(request.url);
    if (url.hostname !== "graph.facebook.com") return Promise.reject(new Error("unknown host"));
    state.urls.push(request.url);
    const path = url.pathname.replace(/^\/v[\d.]+/, "");
    const q = url.searchParams;
    if (path === "/oauth/access_token") {
      if (q.get("client_id") !== options.appId || q.get("client_secret") !== options.appSecret)
        return error(400, 1, "bad client");
      if (q.get("code"))
        return q.get("code") === "good-code"
          ? reply(200, { access_token: "EAAshort-lived-token" })
          : error(400, 100, "bad code");
      if (q.get("grant_type") === "fb_exchange_token" && q.get("fb_exchange_token") === "EAAshort-lived-token")
        return reply(200, { access_token: USER, token_type: "bearer", expires_in: 5_184_000 });
      return error(400, 100, "bad exchange");
    }
    const auth = request.headers.authorization ?? "";
    const isUser = auth === `Bearer ${USER}` && userValid;
    const isPage = auth === `Bearer ${PAGE}`;
    if (!isUser && !isPage) return error(400, 190, "Invalid OAuth access token");
    const body = request.body ? (JSON.parse(request.body) as Record<string, unknown>) : {};

    if (request.method === "GET") {
      if (path === "/me") return reply(200, { id: "9001", name: "Rishabh Test" });
      if (path === "/me/permissions")
        return reply(200, { data: scopes.map((permission) => ({ permission, status: "granted" })) });
      if (path === "/me/adaccounts") return reply(200, { data: state.adAccounts });
      if (path === "/me/accounts") return reply(200, { data: state.pages.map((p) => ({ ...p, access_token: PAGE })) });
      const account = state.adAccounts.find((a) => path === `/${a.id}`);
      if (account) return reply(200, account);
      if (/^\/act_\d+\/insights$/.test(path)) {
        // Two pages, to exercise paging.next.
        const after = Number(q.get("after") ?? 0);
        const slice = state.insights.slice(after, after + 2);
        const next = after + 2 < state.insights.length ? `${url.origin}${url.pathname}?after=${after + 2}` : undefined;
        return reply(200, { data: slice, ...(next ? { paging: { next } } : {}) });
      }
      if (/^\/act_\d+\/campaigns$/.test(path)) {
        const filter = JSON.parse(q.get("filtering") ?? "[]") as { value: string }[];
        return reply(200, { data: state.campaigns.filter((c) => !filter[0] || c.name === filter[0].value) });
      }
      const lead = state.leads.get(path.slice(1));
      if (lead) return isPage ? reply(200, lead) : error(403, 200, "page token required");
      return error(404, 803, `Unknown object ${path}`);
    }

    if (isPage && /^\/\d+\/subscribed_apps$/.test(path)) {
      state.subscriptions.push(path.split("/")[1]!);
      return reply(200, { success: true });
    }
    if (!scopes.includes("ads_management")) return error(403, 200, "ads_management is required");
    const campaign = state.campaigns.find((c) => path === `/${c.id}`);
    if (campaign) {
      state.budgetUpdates.push({ id: campaign.id, daily_budget: String(body.daily_budget) });
      campaign.daily_budget = String(body.daily_budget);
      return reply(200, { success: true });
    }
    if (/^\/\d+\/events$/.test(path)) {
      state.events.push({ pixel: path.split("/")[1]!, body });
      return reply(200, { events_received: (body.data as unknown[]).length, fbtrace_id: "x" });
    }
    if (/^\/act_\d+\/customaudiences$/.test(path)) {
      const audience = {
        id: `aud${state.audiences.length + 1}`,
        name: String(body.name),
        ...(typeof body.rule === "string" ? { rule: JSON.parse(body.rule) as unknown } : {}),
      };
      state.audiences.push(audience);
      return reply(200, { id: audience.id });
    }
    if (/^\/aud\d+\/usersreplace$/.test(path)) {
      const payload = body.payload as { data: unknown[] };
      state.replaced.push({
        audience: path.split("/")[1]!,
        rows: payload.data.length,
        session: body.session as Record<string, unknown>,
      });
      return reply(200, { audience_id: path.split("/")[1], num_received: payload.data.length });
    }
    return error(404, 803, `Unknown POST ${path}`);
  };

  return {
    http,
    state,
    USER,
    revokeUserToken: () => {
      userValid = false;
    },
  };
}
