import { ArrowRightIcon, DatabaseIcon, EyeIcon, KeyRoundIcon, ScrollTextIcon } from "lucide-react";
import Link from "next/link";

const FUNNEL = [
  { label: "AI answers that mention you", width: 100 },
  { label: "Visits from AI assistants", width: 72 },
  { label: "Leads and orders", width: 46 },
  { label: "Revenue", width: 28 },
];

/** The revenue story as a funnel diagram (shape only, no figures). */
export function RevenueSection() {
  return (
    <section aria-labelledby="revenue-heading" className="py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 lg:grid-cols-2">
        <div>
          <p className="text-sm font-medium text-primary">Revenue attribution</p>
          <h2 id="revenue-heading" className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            Prove what AI visibility is worth
          </h2>
          <p className="mt-4 text-muted-foreground">
            Most AI visibility tools stop at a score. Statwide follows the visitor: which assistant sent them, what they
            looked at, whether they became a lead, and which deal or order closed, from your own CRM and store data.
          </p>
          <ul className="mt-6 space-y-2 text-sm">
            {[
              "First-party tracking script, no third-party cookies",
              "HubSpot, Salesforce, Zoho, Shopify and WooCommerce",
              "Results by assistant, with spend from your ad accounts",
            ].map((item) => (
              <li key={item} className="flex gap-2">
                <span className="bg-brand-gradient mt-1.5 size-1.5 shrink-0 rounded-full" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div
          className="rounded-2xl border bg-card p-6 shadow-xs"
          role="img"
          aria-label="Funnel from AI mentions to revenue"
        >
          <div className="space-y-3">
            {FUNNEL.map((step, i) => (
              <div key={step.label}>
                <div
                  className="bg-brand-gradient flex h-12 items-center rounded-lg px-4 text-sm font-medium text-white shadow-sm"
                  style={{ width: `${step.width}%`, opacity: 1 - i * 0.12 }}
                >
                  <span className="truncate">{step.label}</span>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">Diagram. Your own numbers appear in the Results view.</p>
        </div>
      </div>
    </section>
  );
}

const TRUST = [
  {
    icon: EyeIcon,
    title: "Honest measurement",
    body: "Answers come from each provider's official API, with web search where the provider offers it. Every result shows how and when it was collected; answers vary between runs and can differ from a consumer app.",
  },
  {
    icon: DatabaseIcon,
    title: "Your data stays yours",
    body: "Every workspace is isolated in the database itself (row-level security), not just in application code.",
  },
  {
    icon: KeyRoundIcon,
    title: "Encrypted credentials",
    body: "Connections to your CRM, CMS and ad accounts are stored encrypted per workspace.",
  },
  {
    icon: ScrollTextIcon,
    title: "Audit log",
    body: "Every change to brands, members, keys and integrations is recorded and can be reviewed.",
  },
];

export function TrustSection() {
  return (
    <section aria-labelledby="trust-heading" className="bg-muted/40 py-24">
      <div className="mx-auto max-w-6xl px-4">
        <h2 id="trust-heading" className="max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">
          Numbers you can defend in a board meeting
        </h2>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST.map((t) => (
            <div key={t.title}>
              <t.icon className="size-5 text-primary" aria-hidden />
              <h3 className="mt-3 font-semibold">{t.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{t.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const FAQ = [
  {
    q: "Which AI assistants do you track?",
    a: "ChatGPT (OpenAI with web search) and Gemini today, with Claude and Perplexity available as engines. Each result says which engine and collection method produced it.",
  },
  {
    q: "Is this the same answer I see in the ChatGPT app?",
    a: "Close, but not identical. We use the official APIs, which can differ from the consumer apps, and answers vary between runs. That is why we track the same questions repeatedly and report rates, not single answers.",
  },
  {
    q: "How long until I see results?",
    a: "Your first answers arrive as soon as you add prompts and monitoring runs. Changes from content you publish usually take longer, because AI assistants refresh what they cite at their own pace.",
  },
  {
    q: "Do I need a developer?",
    a: "No for monitoring and content. Revenue tracking needs one small script on your site, which a marketer can add with a tag manager.",
  },
  {
    q: "Can agencies manage several clients?",
    a: "Yes. Create one workspace per client, see them all in the All clients view, and send white-label reports from your own domain.",
  },
];

export function FaqSection() {
  return (
    <section id="faq" aria-labelledby="faq-heading" className="scroll-mt-20 py-24">
      <div className="mx-auto max-w-3xl px-4">
        <h2 id="faq-heading" className="text-center text-3xl font-semibold tracking-tight sm:text-4xl">
          Questions, answered
        </h2>
        <div className="mt-10 divide-y rounded-2xl border bg-card">
          {FAQ.map((item) => (
            <details key={item.q} className="group px-6 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {item.q}
                <span className="text-xl text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section className="px-4 pb-24">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-[oklch(0.16_0.03_275)] px-6 py-16 text-center text-white sm:px-16">
        <div className="animate-drift bg-brand-gradient pointer-events-none absolute -top-32 left-1/2 size-[30rem] -translate-x-1/2 rounded-full opacity-40 blur-3xl" />
        <h2 className="relative text-3xl font-semibold tracking-tight sm:text-4xl">
          Find out what AI tells your buyers today
        </h2>
        <p className="relative mx-auto mt-4 max-w-xl text-white/70">
          Add your brand and a few questions; your first answers arrive in minutes.
        </p>
        <Link
          href="/sign-up"
          className="relative mt-8 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-medium text-[oklch(0.2_0.05_275)] transition hover:bg-white/90"
        >
          Start free <ArrowRightIcon className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
