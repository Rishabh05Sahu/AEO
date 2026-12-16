import { CheckIcon, LinkIcon, SparklesIcon } from "lucide-react";

const ENGINES = ["ChatGPT", "Gemini", "Claude", "Perplexity"];
const SOURCES = ["yourbrand.com/pricing", "g2.com/categories/crm", "reddit.com/r/sales"];

/**
 * Hero illustration of the product's core view: one buyer question, the AI answer with the brand
 * ranked and highlighted, its sources, and a mention-rate trend. Labelled as an illustration;
 * the names and numbers are placeholders, not customer data.
 */
export function AnswerIllustration() {
  return (
    <figure className="relative mx-auto w-full max-w-xl" aria-label="Illustration of a tracked AI answer">
      <div className="bg-brand-gradient pointer-events-none absolute -inset-6 rounded-[2rem] opacity-30 blur-2xl" />
      <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[oklch(0.2_0.03_275)]/90 text-left shadow-2xl ring-1 ring-white/5 backdrop-blur">
        <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-3">
          <span className="size-2.5 rounded-full bg-white/20" />
          <span className="size-2.5 rounded-full bg-white/20" />
          <span className="size-2.5 rounded-full bg-white/20" />
          <div className="ml-3 flex gap-1.5">
            {ENGINES.map((engine, i) => (
              <span
                key={engine}
                className={
                  i === 0
                    ? "rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[oklch(0.2_0.05_275)]"
                    : "rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-white/70"
                }
              >
                {engine}
              </span>
            ))}
          </div>
        </div>
        <div className="space-y-4 p-5 text-sm">
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-white/10 px-3.5 py-2 text-white/90">
            What&apos;s the best CRM for a 20-person sales team?
          </p>
          <div className="flex gap-3">
            <span className="bg-brand-gradient grid size-7 shrink-0 place-items-center rounded-full">
              <SparklesIcon className="size-3.5 text-white" aria-hidden />
            </span>
            <div className="min-w-0 space-y-2 text-white/80">
              <p>For a team that size, three options come up most:</p>
              <ol className="space-y-1.5">
                <li className="flex items-center gap-2 rounded-lg bg-[oklch(0.62_0.2_320)]/20 px-2.5 py-1.5 ring-1 ring-[oklch(0.62_0.2_320)]/50">
                  <span className="font-semibold text-white">1. YourBrand</span>
                  <span className="truncate text-white/70">· fast setup, fair pricing</span>
                  <CheckIcon className="ml-auto size-4 shrink-0 text-emerald-300" aria-hidden />
                </li>
                <li className="px-2.5">2. Competitor A · enterprise focus</li>
                <li className="px-2.5">
                  3. Competitor B · strong integrations
                  <span className="animate-caret ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 bg-white/70" />
                </li>
              </ol>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {SOURCES.map((source) => (
                  <span
                    key={source}
                    className="inline-flex items-center gap-1 rounded-md bg-white/5 px-2 py-0.5 text-[11px] text-white/60"
                  >
                    <LinkIcon className="size-3" aria-hidden />
                    {source}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-px border-t border-white/10 bg-white/10 text-center">
          {[
            ["Mentioned", "Yes"],
            ["Position", "#1"],
            ["Sources cited", "3"],
          ].map(([label, value]) => (
            <div key={label} className="bg-[oklch(0.2_0.03_275)] px-2 py-3">
              <p className="text-[11px] text-white/50">{label}</p>
              <p className="font-semibold text-white">{value}</p>
            </div>
          ))}
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-white/40">
        Illustration. Brand names are placeholders.
      </figcaption>
    </figure>
  );
}
