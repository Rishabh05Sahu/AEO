import {
  BotIcon,
  BriefcaseIcon,
  FileTextIcon,
  LightbulbIcon,
  RadarIcon,
  SwordsIcon,
  TrendingUpIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/shared/utilities/cn";

const STEPS = [
  {
    title: "See where you stand",
    body: "Run your buyers' real questions through AI answer engines on a schedule. See who is recommended, in what order, and which sources the answer relied on.",
  },
  {
    title: "Understand why",
    body: "Find the pages and sites AI cites for competitors, wrong facts or prices it states about you, and gaps in your own content and product listings.",
  },
  {
    title: "Fix it",
    body: "Draft pages that answer those questions from your verified facts, publish to WordPress or Shopify after approval, and correct product data.",
  },
  {
    title: "Measure the result",
    body: "Track changes in answers over time and connect visits from AI assistants to leads and revenue through your CRM.",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-heading" className="scroll-mt-20 py-24">
      <div className="mx-auto max-w-6xl px-4">
        <p className="text-sm font-medium text-primary">How it works</p>
        <h2 id="how-heading" className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">
          From &ldquo;are we even mentioned?&rdquo; to revenue you can attribute
        </h2>
        <ol className="mt-14 grid gap-8 md:grid-cols-4">
          {STEPS.map((step, i) => (
            <li key={step.title} className="relative">
              <div className="flex items-center gap-3">
                <span className="bg-brand-gradient grid size-9 place-items-center rounded-full text-sm font-semibold text-white">
                  {i + 1}
                </span>
                {i < STEPS.length - 1 ? <span className="hidden h-px flex-1 bg-border md:block" aria-hidden /> : null}
              </div>
              <h3 className="mt-5 font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

interface Feature {
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  body: string;
  points: string[];
  wide?: boolean;
}

const FEATURES: Feature[] = [
  {
    icon: RadarIcon,
    eyebrow: "Monitor",
    title: "Every answer, every engine, on a schedule",
    body: "Track the prompts your buyers use across ChatGPT, Gemini, Claude and Perplexity, in 33 languages and per country.",
    points: ["Mention rate and position", "Cited sources per answer", "Visibility by market"],
    wide: true,
  },
  {
    icon: SwordsIcon,
    eyebrow: "Compete",
    title: "Know why they win",
    body: "Share of voice against your competitors, battlecards, and alerts when an answer changes.",
    points: ["Competitor changes", "Battlecards"],
  },
  {
    icon: LightbulbIcon,
    eyebrow: "Improve",
    title: "A prioritised fix list",
    body: "Content gaps from your sitemap, wrong facts, AI crawler access and shopping feed issues, ranked by impact.",
    points: ["Opportunities", "Fact checks", "Crawler analytics"],
  },
  {
    icon: FileTextIcon,
    eyebrow: "Create",
    title: "Content grounded in your facts",
    body: "Draft answer pages from verified claims, review them, and publish to WordPress or Shopify.",
    points: ["Approval workflow", "One-click publish"],
  },
  {
    icon: BotIcon,
    eyebrow: "Automate",
    title: "An AI analyst and agents that do the work",
    body: "Ask questions about your data, run multi-step agent workflows, and keep research in AI sheets.",
    points: ["Analyst chat", "Agent workflows", "Sheets"],
  },
  {
    icon: TrendingUpIcon,
    eyebrow: "Grow revenue",
    title: "From AI mention to closed deal",
    body: "A first-party script tracks visits from AI assistants; leads, orders and deals from HubSpot, Salesforce, Zoho, Shopify and WooCommerce are attributed back.",
    points: ["Website AI assistant", "Lead routing and alerts", "Ad spend from Google, Meta, LinkedIn"],
    wide: true,
  },
  {
    icon: BriefcaseIcon,
    eyebrow: "Agencies",
    title: "Run every client from one place",
    body: "An all-clients view, white-label reports on your own domain, and scheduled report emails.",
    points: ["Custom report domain", "Scheduled delivery"],
  },
];

export function FeatureGrid() {
  return (
    <section id="features" aria-labelledby="features-heading" className="scroll-mt-20 bg-muted/40 py-24">
      <div className="mx-auto max-w-6xl px-4">
        <p className="text-sm font-medium text-primary">The platform</p>
        <h2 id="features-heading" className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">
          Everything between &ldquo;AI doesn&apos;t know us&rdquo; and a full pipeline
        </h2>
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {FEATURES.map((f) => (
            <article
              key={f.title}
              className={cn(
                "group relative overflow-hidden rounded-2xl border bg-card p-6 shadow-xs transition hover:-translate-y-0.5 hover:shadow-lg",
                f.wide && "md:col-span-2",
              )}
            >
              <div className="bg-brand-gradient pointer-events-none absolute -top-20 -right-20 size-48 rounded-full opacity-0 blur-3xl transition-opacity group-hover:opacity-20" />
              <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
                <f.icon className="size-5" aria-hidden />
              </span>
              <p className="mt-5 text-xs font-medium tracking-wider text-muted-foreground uppercase">{f.eyebrow}</p>
              <h3 className="mt-1 text-lg font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{f.body}</p>
              <ul className="mt-4 flex flex-wrap gap-1.5">
                {f.points.map((p) => (
                  <li key={p} className="rounded-full border bg-background px-2.5 py-0.5 text-xs text-muted-foreground">
                    {p}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
