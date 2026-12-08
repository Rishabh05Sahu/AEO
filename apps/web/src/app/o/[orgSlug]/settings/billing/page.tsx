import { getBilling, syncBilling } from "@acknowleg/domain/billing";
import { cmsHttp } from "@acknowleg/domain/content";
import { can } from "@acknowleg/tenancy";
import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { checkoutAction, portalAction, syncBillingAction } from "@/modules/billing/actions";
import { PaddleCheckoutButton } from "@/modules/billing/paddle-checkout-button";
import { requireTenant } from "@/server/tenant";
import { ActionButton } from "@/shared/components/action-button";
import { PageHeader } from "@/shared/components/page-header";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDate } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Billing" };

const n = (v: number) => v.toLocaleString("en-US");

export default async function BillingPage({ params, searchParams }: PageProps<"/o/[orgSlug]/settings/billing">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  if (!can(ctx, "billing:manage")) forbidden();
  const checkout = (await searchParams).checkout;
  // Back from checkout: read the subscription now instead of waiting for the webhook.
  if (checkout === "success") await syncBilling(ctx, cmsHttp()).catch(() => undefined);
  const billing = await getBilling(ctx);
  const current = billing.plans.find((p) => p.id === billing.plan);
  const canBuy = billing.plan === "free" || !billing.status || billing.status === "canceled";

  return (
    <>
      <PageHeader
        title="Billing"
        description="Plans are billed monthly in USD through Paddle, our merchant of record: Paddle takes the payment and handles invoices and sales tax or VAT worldwide. Payment details are entered only in Paddle’s checkout."
      />
      <div className="space-y-6">
        {checkout === "success" ? (
          <p role="status" className="rounded-md border border-emerald-500 p-3 text-sm">
            Thank you. Your plan is shown below; it can take a minute for Paddle to confirm a new payment.
          </p>
        ) : null}
        {!billing.configured ? (
          <p className="rounded-md border border-amber-500 p-3 text-sm">
            Billing is not configured on this server yet (PADDLE_API_KEY and PADDLE_CLIENT_TOKEN).
          </p>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              Current plan: {current?.name ?? billing.plan}
              {billing.status ? (
                <Badge variant={billing.status === "past_due" ? "destructive" : "outline"}>{billing.status}</Badge>
              ) : null}
            </CardTitle>
            <CardDescription>
              Limits now: {n(billing.limits["prompts.active"])} active prompts,{" "}
              {n(billing.limits["answer_engine.calls.monthly"])} AI answer-engine calls a month,{" "}
              {n(billing.limits["competitors.per_brand"])} competitors per brand.
              {billing.currentPeriodEnd
                ? ` ${billing.cancelAtPeriodEnd ? "Ends" : "Renews"} ${formatDate(billing.currentPeriodEnd)}.`
                : ""}
              {billing.status === "past_due"
                ? " The last payment failed; Paddle is retrying. Update the payment method in Manage billing."
                : ""}
            </CardDescription>
          </CardHeader>
          {billing.hasSubscription && billing.configured ? (
            <CardContent className="flex gap-2">
              <ActionButton action={portalAction.bind(null, orgSlug)}>Manage billing</ActionButton>
              <ActionButton action={syncBillingAction.bind(null, orgSlug)} variant="outline">
                Refresh
              </ActionButton>
            </CardContent>
          ) : null}
        </Card>
        <div className="grid gap-4 md:grid-cols-3">
          {billing.plans.map((p) => (
            <Card key={p.id} aria-label={`${p.name} plan`}>
              <CardHeader>
                <CardTitle className="text-base">{p.name}</CardTitle>
                <CardDescription>{p.priceUsd ? `$${p.priceUsd} per month` : "Free"}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <ul className="space-y-1">
                  <li>{n(p.limits["prompts.active"])} active prompts</li>
                  <li>{n(p.limits["answer_engine.calls.monthly"])} AI answer-engine calls / month</li>
                  <li>{n(p.limits["competitors.per_brand"])} competitors per brand</li>
                </ul>
                {p.id === billing.plan ? (
                  <Badge variant="outline">Current plan</Badge>
                ) : p.id !== "free" && billing.checkout && canBuy ? (
                  <PaddleCheckoutButton
                    action={checkoutAction.bind(null, orgSlug, p.id)}
                    label={`Choose ${p.name}`}
                    clientToken={billing.checkout.clientToken}
                    sandbox={billing.checkout.sandbox}
                  />
                ) : p.id !== "free" && billing.configured && !canBuy ? (
                  <p className="text-xs text-muted-foreground">Switch plans from Manage billing.</p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Need more, SSO or invoicing? Enterprise plans are set up on request.
        </p>
      </div>
    </>
  );
}
