import type { CmsHttp } from "@acknowleg/domain/content";

/**
 * In-memory Paddle Billing (sandbox host) for the calls billing makes: customers (unique email,
 * 409 customer_already_exists), prices with custom_data, transactions, portal sessions,
 * subscriptions by customer, and product/price creation.
 */
export function fakePaddle(apiKey: string) {
  const prices: {
    id: string;
    custom_data: Record<string, string>;
    unit_price: { amount: string; currency_code: string };
  }[] = [
    { id: "pri_starter", custom_data: { agpPlan: "starter" }, unit_price: { amount: "9900", currency_code: "USD" } },
    { id: "pri_growth", custom_data: { agpPlan: "growth" }, unit_price: { amount: "39900", currency_code: "USD" } },
  ];
  const customers: { id: string; email: string }[] = [];
  const transactions: Record<string, unknown>[] = [];
  const subscriptions: Record<string, unknown>[] = [];
  const created: string[] = [];
  const reply = (status: number, body: unknown) => Promise.resolve({ status, body: JSON.stringify(body) });
  const data = (status: number, value: unknown) => reply(status, { data: value, meta: { request_id: "req_1" } });

  const http: CmsHttp = (request) => {
    const url = new URL(request.url);
    if (url.hostname !== "sandbox-api.paddle.com") return Promise.reject(new Error("unknown host"));
    if (request.headers.authorization !== `Bearer ${apiKey}`)
      return reply(403, { error: { type: "request_error", code: "forbidden", detail: "Invalid API key" } });
    const body = request.body ? (JSON.parse(request.body) as Record<string, unknown>) : {};
    const route = `${request.method} ${url.pathname}`;
    if (route === "POST /customers") {
      const taken = customers.find((c) => c.email === body.email);
      if (taken)
        return reply(409, {
          error: {
            type: "request_error",
            code: "customer_already_exists",
            detail: `Customer email conflicts with existing customer ID ${taken.id}`,
          },
        });
      const customer = { id: `ctm_${customers.length + 1}abc`, email: String(body.email) };
      customers.push(customer);
      return data(201, customer);
    }
    if (route === "GET /customers")
      return data(
        200,
        customers.filter((c) => c.email === url.searchParams.get("email")),
      );
    if (route === "GET /prices") return data(200, prices);
    if (route === "POST /transactions") {
      transactions.push(body);
      return data(201, { id: `txn_${transactions.length}`, checkout: { url: null } });
    }
    if (/^POST \/customers\/ctm_\w+\/portal-sessions$/.test(route))
      return data(201, { urls: { general: { overview: "https://sandbox-customer-portal.paddle.com/cpl_1" } } });
    if (route === "GET /subscriptions")
      return data(
        200,
        subscriptions.filter((s) => s.customer_id === url.searchParams.get("customer_id")),
      );
    if (route === "POST /products") {
      created.push(`product:${String(body.name)}:${String(body.tax_category)}`);
      return data(201, { id: `pro_${created.length}` });
    }
    if (route === "POST /prices") {
      const unit = body.unit_price as { amount: string; currency_code: string };
      const id = `pri_new_${created.length}`;
      prices.push({ id, custom_data: body.custom_data as Record<string, string>, unit_price: unit });
      created.push(`price:${(body.custom_data as { agpPlan: string }).agpPlan}:${unit.amount}:${unit.currency_code}`);
      return data(201, { id });
    }
    return reply(404, { error: { type: "request_error", code: "not_found", detail: `No route ${route}` } });
  };

  /** A subscription as Paddle sends it in subscription.* notifications. */
  const subscription = (over: {
    customerId: string;
    organizationId: string;
    plan: string;
    status?: string;
    id?: string;
    cancel?: boolean;
  }) => ({
    id: over.id ?? "sub_1",
    status: over.status ?? "active",
    customer_id: over.customerId,
    custom_data: { organizationId: over.organizationId },
    current_billing_period: { starts_at: "2026-12-04T00:00:00Z", ends_at: "2027-01-04T00:00:00Z" },
    scheduled_change: over.cancel ? { action: "cancel", effective_at: "2027-01-04T00:00:00Z", resume_at: null } : null,
    items: [
      {
        status: "active",
        quantity: 1,
        price: prices.find((p) => p.custom_data.agpPlan === over.plan) ?? { id: "pri_x", custom_data: null },
      },
    ],
  });

  return { http, prices, customers, transactions, subscriptions, created, subscription };
}
