import { ArrowRightIcon, MessageSquareTextIcon, RadarIcon, TagIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Button } from "@/shared/components/ui/button";

const STEPS = [
  { icon: TagIcon, title: "Add your brand", body: "Its name and the domain AI assistants should associate with it." },
  {
    icon: MessageSquareTextIcon,
    title: "Add your buyers' questions",
    body: "The prompts people type into ChatGPT or Gemini, and the competitors you want to compare with.",
  },
  {
    icon: RadarIcon,
    title: "See where you stand",
    body: "Statwide asks the AI engines on a schedule and shows who is recommended, and why.",
  },
];

/** First-run home: three steps and one action, instead of empty numbers. */
export function GettingStarted({ orgSlug }: { orgSlug: string }) {
  return (
    <section className="relative overflow-hidden rounded-2xl border bg-card p-6 shadow-xs sm:p-10">
      <div className="bg-brand-gradient pointer-events-none absolute -top-24 -right-24 size-72 rounded-full opacity-15 blur-3xl" />
      <h2 className="text-xl font-semibold tracking-tight">Get started in three steps</h2>
      <p className="mt-1 max-w-xl text-sm text-muted-foreground">
        AI visibility monitoring, competitors and prompts all build on a brand.
      </p>
      <ol className="mt-8 grid gap-6 md:grid-cols-3">
        {STEPS.map((step, i) => (
          <li key={step.title} className="relative">
            <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
              <step.icon className="size-5" aria-hidden />
            </span>
            <p className="mt-3 text-xs font-medium text-muted-foreground">Step {i + 1}</p>
            <p className="font-medium">{step.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
          </li>
        ))}
      </ol>
      <Button asChild size="lg" className="mt-8">
        <Link href={`/o/${orgSlug}/brands/new` as Route}>
          Add your first brand <ArrowRightIcon aria-hidden />
        </Link>
      </Button>
    </section>
  );
}
