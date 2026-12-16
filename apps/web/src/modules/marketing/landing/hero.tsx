import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import { AnswerIllustration } from "./answer-illustration";

/** Engines Statwide collects answers from (repeated to fill the scrolling strip). */
const ENGINES = ["ChatGPT", "Gemini", "Claude", "Perplexity", "ChatGPT", "Gemini", "Claude", "Perplexity"];

/** Dark hero: the promise, two actions, and the product's core view right beside them. */
export function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-[oklch(0.16_0.03_275)] text-white">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="animate-drift absolute -top-40 -left-32 size-[34rem] rounded-full bg-[oklch(0.5_0.25_285)] opacity-40 blur-3xl" />
        <div className="animate-drift absolute top-20 -right-40 size-[30rem] rounded-full bg-[oklch(0.55_0.22_320)] opacity-30 blur-3xl [animation-delay:-6s]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,oklch(1_0_0/6%)_1px,transparent_1px),linear-gradient(to_bottom,oklch(1_0_0/6%)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)] bg-[size:48px_48px]" />
      </div>
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pt-20 pb-16 lg:grid-cols-[1.05fr_1fr] lg:pt-28 lg:pb-24">
        <div className="animate-rise text-center lg:text-left">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-white/80">
            <span className="size-1.5 rounded-full bg-emerald-400" />
            AI visibility, fixes and revenue in one place
          </p>
          <h1 className="mt-6 text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
            Get recommended by <span className="text-brand-gradient">AI assistants</span>, and turn it into customers
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg text-pretty text-white/70 lg:mx-0">
            Your buyers now ask ChatGPT and Gemini before they visit your site. Statwide shows what those assistants say
            about you, why competitors get picked instead, how to fix it, and what it is worth.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3 lg:justify-start">
            <Link
              href="/sign-up"
              className="group bg-brand-gradient inline-flex items-center gap-2 rounded-full px-6 py-3 font-medium shadow-lg shadow-[oklch(0.5_0.25_285)]/30 transition hover:brightness-110"
            >
              Start free
              <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
            <Link
              href="/pricing"
              className="inline-flex items-center rounded-full border border-white/20 px-6 py-3 font-medium text-white/90 transition hover:bg-white/10"
            >
              See pricing
            </Link>
          </div>
          <p className="mt-4 text-sm text-white/50">Free plan included. No card needed to start.</p>
        </div>
        <div className="animate-rise [animation-delay:150ms]">
          <AnswerIllustration />
        </div>
      </div>
      <div className="border-t border-white/10 py-6">
        <p className="text-center text-xs tracking-wider text-white/40 uppercase">
          Built for the answer engines your buyers use
        </p>
        <div className="relative mx-auto mt-4 max-w-4xl overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_15%,black_85%,transparent)]">
          <div className="animate-marquee flex w-max gap-12 pr-12">
            {[...ENGINES, ...ENGINES].map((engine, i) => (
              <span key={i} className="text-lg font-medium whitespace-nowrap text-white/60">
                {engine}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
