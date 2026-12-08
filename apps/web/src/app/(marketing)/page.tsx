import { listMyOrganizations } from "@acknowleg/domain/organizations";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/session";

export const metadata: Metadata = {
  title: { absolute: "Acknowleg: see and grow how AI assistants recommend your brand" },
  description:
    "Track how ChatGPT, Gemini and other AI assistants answer your buyers' questions, find why competitors are recommended instead of you, fix it, and measure the revenue.",
};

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

/** Signed-in visitors go to their workspace; everyone else sees the product page. */
export default async function HomePage() {
  const user = await getSessionUser();
  if (user) {
    const [first] = await listMyOrganizations(user.id);
    redirect(first ? `/o/${first.slug}` : "/onboarding");
  }
  return (
    <div className="mx-auto max-w-5xl px-4">
      <section className="py-16 text-center">
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight">
          Get recommended by AI assistants, and turn it into customers
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-muted-foreground">
          Acknowleg shows how ChatGPT, Gemini and other AI answer engines respond when buyers ask about your category,
          explains why competitors are chosen, and helps you fix it.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/sign-up" className="rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground">
            Start free
          </Link>
          <Link href="/pricing" className="rounded-md border px-4 py-2 font-medium">
            See pricing
          </Link>
        </div>
      </section>
      <section className="grid gap-6 md:grid-cols-2" aria-label="How it works">
        {STEPS.map((step, index) => (
          <div key={step.title} className="rounded-lg border p-5">
            <p className="text-sm text-muted-foreground">Step {index + 1}</p>
            <h2 className="mt-1 font-semibold">{step.title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{step.body}</p>
          </div>
        ))}
      </section>
      <p className="mt-10 text-sm text-muted-foreground">
        How we measure: answers are collected through each AI provider&apos;s official API with web search, which can
        differ from what one person sees in a consumer app, and answers vary between runs. Every result shows how and
        when it was collected.
      </p>
    </div>
  );
}
