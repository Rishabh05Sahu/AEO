import { PLANS } from "@acknowleg/domain/billing";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Pricing" };

const n = (v: number) => v.toLocaleString("en-US");

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Pricing</h1>
      <p className="mt-2 text-muted-foreground">
        Monthly plans in US dollars. Cancel any time from your billing page; your plan stays active until the end of the
        paid period. Sales tax or VAT is added by Paddle where it applies.
      </p>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {Object.entries(PLANS).map(([id, plan]) => (
          <div key={id} className="flex flex-col rounded-lg border p-5" aria-label={`${plan.name} plan`}>
            <h2 className="font-semibold">{plan.name}</h2>
            <p className="mt-1 text-2xl font-semibold">${plan.priceUsd}</p>
            <p className="text-sm text-muted-foreground">per month</p>
            <ul className="mt-4 flex-1 space-y-1 text-sm">
              <li>{n(plan.limits["prompts.active"])} tracked prompts</li>
              <li>{n(plan.limits["answer_engine.calls.monthly"])} AI answer checks a month</li>
              <li>{n(plan.limits["competitors.per_brand"])} competitors per brand</li>
            </ul>
            <Link href="/sign-up" className="mt-4 rounded-md border px-3 py-2 text-center text-sm font-medium">
              {plan.priceUsd ? `Start with ${plan.name}` : "Start free"}
            </Link>
          </div>
        ))}
      </div>
      <p className="mt-6 text-sm text-muted-foreground">
        Need more volume, single sign-on or invoicing?{" "}
        <Link href="/contact" className="underline">
          Contact us
        </Link>{" "}
        about Enterprise.
      </p>
    </div>
  );
}
