import { PLANS } from "@statwide/domain/billing";
import { CheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "@/shared/utilities/cn";

export const metadata: Metadata = { title: "Pricing" };

const n = (v: number) => v.toLocaleString("en-US");
const BLURB: Record<string, string> = {
  free: "See where your brand stands in AI answers.",
  starter: "For one brand that wants to win its category.",
  growth: "For teams and agencies running several brands.",
};
const RECOMMENDED = "growth";
/** No feature is plan-gated: plans differ only in volume. */
const INCLUDED = [
  "ChatGPT, Gemini, Claude and Perplexity",
  "Competitors, citations and alerts",
  "Opportunities, facts and content drafting",
  "AI analyst, agents and sheets",
  "AI traffic, leads and revenue attribution",
  "White-label client reports",
];
const ROWS: { label: string; short: string; key: keyof (typeof PLANS)["free"]["limits"] }[] = [
  { label: "Tracked prompts", short: "tracked prompts", key: "prompts.active" },
  { label: "AI answer checks a month", short: "AI answer checks a month", key: "answer_engine.calls.monthly" },
  { label: "Competitors per brand", short: "competitors per brand", key: "competitors.per_brand" },
];
const FAQ = [
  [
    "What is an AI answer check?",
    "One question asked to one AI engine once. Tracking 25 prompts on 2 engines every day uses about 1,500 checks a month.",
  ],
  [
    "Can I change or cancel my plan?",
    "Any time from your billing page. When you cancel, your plan stays active until the end of the paid period.",
  ],
  [
    "Are taxes included?",
    "Prices are in US dollars. Sales tax or VAT is added by Paddle, our merchant of record, where it applies.",
  ],
  ["Do you offer Enterprise?", "Yes: higher volume, single sign-on and invoicing. Contact us and we will set it up."],
];

export default function PricingPage() {
  const plans = Object.entries(PLANS);
  return (
    <>
      <section className="relative isolate overflow-hidden bg-[oklch(0.16_0.03_275)] pt-20 pb-40 text-center text-white">
        <div className="animate-drift bg-brand-gradient pointer-events-none absolute -top-40 left-1/2 -z-10 size-[36rem] -translate-x-1/2 rounded-full opacity-30 blur-3xl" />
        <p className="text-sm font-medium text-white/60">Pricing</p>
        <h1 className="mx-auto mt-3 max-w-2xl px-4 text-4xl font-semibold tracking-tight sm:text-5xl">
          Every feature on every plan. Pay for volume.
        </h1>
        <p className="mx-auto mt-4 max-w-xl px-4 text-white/70">
          Monthly plans in US dollars. Start free, upgrade when you track more questions.
        </p>
      </section>
      <div className="mx-auto -mt-28 max-w-6xl px-4">
        <div className="grid gap-4 md:grid-cols-3">
          {plans.map(([id, plan]) => {
            const featured = id === RECOMMENDED;
            return (
              <div
                key={id}
                aria-label={`${plan.name} plan`}
                className={cn(
                  "relative flex flex-col rounded-2xl border bg-card p-6 shadow-sm",
                  featured && "border-transparent shadow-xl ring-2 ring-primary",
                )}
              >
                {featured ? (
                  <span className="bg-brand-gradient absolute -top-3 left-6 rounded-full px-3 py-0.5 text-xs font-medium text-white">
                    Recommended
                  </span>
                ) : null}
                <h2 className="text-lg font-semibold">{plan.name}</h2>
                <p className="mt-1 min-h-10 text-sm text-muted-foreground">{BLURB[id]}</p>
                <p className="mt-4 flex items-baseline gap-1">
                  <span className="text-4xl font-semibold tracking-tight">${plan.priceUsd}</span>
                  <span className="text-sm text-muted-foreground">per month</span>
                </p>
                <Link
                  href="/sign-up"
                  className={cn(
                    "mt-6 rounded-full px-4 py-2.5 text-center text-sm font-medium transition",
                    featured ? "bg-brand-gradient text-white hover:brightness-110" : "border hover:bg-accent",
                  )}
                >
                  {plan.priceUsd ? `Start with ${plan.name}` : "Start free"}
                </Link>
                <ul className="mt-6 space-y-2 border-t pt-6 text-sm">
                  {ROWS.map((row) => (
                    <li key={row.key} className="flex gap-2">
                      <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                      <span>
                        <strong className="font-semibold">{n(plan.limits[row.key])}</strong> {row.short}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        <section aria-labelledby="included-heading" className="mt-16 rounded-2xl border bg-muted/40 p-8">
          <h2 id="included-heading" className="text-xl font-semibold">
            Included on every plan
          </h2>
          <ul className="mt-5 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {INCLUDED.map((item) => (
              <li key={item} className="flex gap-2">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="compare-heading" className="mt-16 overflow-x-auto">
          <h2 id="compare-heading" className="text-xl font-semibold">
            Compare plans
          </h2>
          <table className="mt-5 w-full min-w-[540px] text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-3 font-medium text-muted-foreground">Limit</th>
                {plans.map(([id, plan]) => (
                  <th key={id} className={cn("py-3 text-right font-semibold", id === RECOMMENDED && "text-primary")}>
                    {plan.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row.key} className="border-b">
                  <td className="py-3">{row.label}</td>
                  {plans.map(([id, plan]) => (
                    <td key={id} className="py-3 text-right tabular-nums">
                      {n(plan.limits[row.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section aria-labelledby="pricing-faq" className="mx-auto mt-16 max-w-3xl">
          <h2 id="pricing-faq" className="text-xl font-semibold">
            Pricing questions
          </h2>
          <div className="mt-5 divide-y rounded-2xl border bg-card">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group px-6 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {q}
                  <span className="text-xl text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-8 pb-8 text-center text-sm text-muted-foreground">
            Need more volume, single sign-on or invoicing?{" "}
            <Link href="/contact" className="font-medium text-primary underline-offset-4 hover:underline">
              Contact us
            </Link>{" "}
            about Enterprise.
          </p>
        </section>
      </div>
    </>
  );
}
