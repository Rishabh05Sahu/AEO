import type { CmsHttp } from "@acknowleg/domain/content";

export interface FakeContact {
  id: string;
  email: string;
  createdate: string;
  lifecyclestage?: string;
  source?: string;
}
export interface FakeDeal {
  id: string;
  dealname: string;
  amount: string;
  createdate: string;
  closedate?: string;
  won?: boolean;
  closed?: boolean;
  contactId: string;
}

/**
 * In-memory HubSpot: the 2026-03 OAuth token and introspection endpoints, plus paged CRM
 * contacts and deals (100 per page) behind 30-minute bearer tokens.
 */
export function fakeHubSpot(options: {
  clientId: string;
  clientSecret: string;
  hubId: number;
  currency?: string;
  /** Grant the optional crm.objects.contacts.write scope (lead push). */
  writeContacts?: boolean;
}) {
  /** Contacts created or updated through the write API (lead push), by email. */
  const written = new Map<string, { id: string; properties: Record<string, string> }>();
  const writes: { method: string; path: string }[] = [];
  const contacts: FakeContact[] = [];
  const deals: FakeDeal[] = [];
  let generation = 0;
  let access = "";
  let refresh = "";
  let accessValid = true;
  const refreshes: string[] = [];
  const json = (status: number, body: unknown) => Promise.resolve({ status, body: JSON.stringify(body) });
  const issue = () => {
    generation += 1;
    access = `hs-access-${generation}-token`;
    refresh ||= "hs-refresh-token-1";
    accessValid = true;
    return { token_type: "bearer", access_token: access, refresh_token: refresh, expires_in: 1800 };
  };
  const pageOf = <T>(items: T[], url: URL) => {
    const start = Number(url.searchParams.get("after") ?? 0);
    const limit = Math.min(Number(url.searchParams.get("limit") ?? 10), 100);
    const slice = items.slice(start, start + limit);
    const next = start + slice.length;
    return { results: slice, ...(next < items.length ? { paging: { next: { after: String(next) } } } : {}) };
  };

  const http: CmsHttp = (request) => {
    const url = new URL(request.url);
    if (url.hostname !== "api.hubapi.com") return Promise.reject(new Error("unknown host"));
    if (url.pathname.startsWith("/crm/v3/objects/contacts") && request.method !== "GET") {
      if (!accessValid || request.headers.authorization !== `Bearer ${access}`)
        return json(401, { category: "EXPIRED_AUTHENTICATION" });
      writes.push({ method: request.method, path: url.pathname + url.search });
      if (!options.writeContacts) return json(403, { category: "MISSING_SCOPES" });
      const body = JSON.parse(request.body ?? "{}") as { properties: Record<string, string> };
      if (request.method === "PATCH") {
        const email = decodeURIComponent(url.pathname.split("/").pop() ?? "").toLowerCase();
        const existing = written.get(email);
        if (!existing) return json(404, { category: "OBJECT_NOT_FOUND" });
        Object.assign(existing.properties, body.properties);
        return json(200, { id: existing.id, properties: existing.properties });
      }
      const email = body.properties.email?.toLowerCase() ?? "";
      if (written.has(email)) return json(409, { category: "CONFLICT", message: "Contact already exists" });
      const contact = { id: String(9000 + written.size), properties: { ...body.properties } };
      written.set(email, contact);
      return json(201, contact);
    }
    if (request.method === "POST") {
      const form = new URLSearchParams(request.body ?? "");
      if (form.get("client_id") !== options.clientId || form.get("client_secret") !== options.clientSecret)
        return json(401, { status: "error", message: "bad client" });
      if (url.pathname === "/oauth/2026-03/token/introspect") {
        return json(
          200,
          form.get("token") === access
            ? {
                active: true,
                hub_id: options.hubId,
                scopes: [
                  "oauth",
                  "crm.objects.contacts.read",
                  "crm.objects.deals.read",
                  ...(options.writeContacts ? ["crm.objects.contacts.write"] : []),
                ],
              }
            : { active: false },
        );
      }
      if (url.pathname === "/oauth/2026-03/token") {
        if (form.get("grant_type") === "authorization_code")
          return form.get("code") === "good-code" ? json(200, issue()) : json(400, { status: "BAD_AUTH_CODE" });
        if (form.get("grant_type") === "refresh_token") {
          refreshes.push(form.get("refresh_token") ?? "");
          return form.get("refresh_token") === refresh
            ? json(200, issue())
            : json(400, { status: "BAD_REFRESH_TOKEN" });
        }
      }
      return json(404, {});
    }
    if (!accessValid || request.headers.authorization !== `Bearer ${access}`)
      return json(401, { category: "EXPIRED_AUTHENTICATION" });
    if (url.pathname === "/account-info/v3/details")
      return json(200, { portalId: options.hubId, companyCurrency: options.currency ?? "USD" });
    if (url.pathname === "/crm/v3/objects/contacts") {
      return json(
        200,
        pageOf(
          contacts.map((c) => ({
            id: c.id,
            properties: {
              email: c.email,
              createdate: c.createdate,
              lifecyclestage: c.lifecyclestage ?? "lead",
              hs_analytics_source: c.source ?? "DIRECT_TRAFFIC",
            },
          })),
          url,
        ),
      );
    }
    if (url.pathname === "/crm/v3/objects/deals") {
      return json(
        200,
        pageOf(
          deals.map((d) => ({
            id: d.id,
            properties: {
              dealname: d.dealname,
              amount: d.amount,
              createdate: d.createdate,
              closedate: d.closedate ?? null,
              hs_is_closed_won: String(Boolean(d.won)),
              hs_is_closed: String(Boolean(d.closed || d.won)),
            },
            associations: { contacts: { results: [{ id: d.contactId, type: "deal_to_contact" }] } },
          })),
          url,
        ),
      );
    }
    return json(404, {});
  };
  return {
    http,
    contacts,
    deals,
    written,
    writes,
    refreshes,
    get accessToken() {
      return access;
    },
    expireAccessToken: () => {
      accessValid = false;
    },
    revokeRefreshToken: () => {
      refresh = "revoked-refresh-token";
    },
  };
}
