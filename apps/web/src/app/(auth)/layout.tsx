import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSessionUser } from "@/server/session";
import { Logo } from "@/shared/components/logo";

const POINTS = [
  "See how ChatGPT, Gemini, Claude and Perplexity answer your buyers",
  "Find out why competitors get recommended instead of you",
  "Fix it with content grounded in your verified facts",
  "Connect AI visits to leads, deals and revenue",
];

/** Sign-in and sign-up: the form on the right, what you get on the left (wide screens only). */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  if (await getSessionUser()) redirect("/");
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <aside className="relative isolate hidden overflow-hidden bg-[oklch(0.16_0.03_275)] p-12 text-white lg:flex lg:flex-col">
        <div className="animate-drift pointer-events-none absolute -bottom-40 -left-24 -z-10 size-[32rem] rounded-full bg-[oklch(0.5_0.25_285)] opacity-40 blur-3xl" />
        <div className="animate-drift pointer-events-none absolute -top-32 right-0 -z-10 size-[26rem] rounded-full bg-[oklch(0.55_0.22_320)] opacity-30 blur-3xl [animation-delay:-7s]" />
        <Link href="/" aria-label="Statwide home">
          <Logo className="text-lg" />
        </Link>
        <div className="my-auto max-w-md">
          <h2 className="text-3xl font-semibold tracking-tight">
            Be the answer when buyers ask <span className="text-brand-gradient">AI</span>
          </h2>
          <ul className="mt-8 space-y-4">
            {POINTS.map((point) => (
              <li key={point} className="flex gap-3 text-white/80">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-white/10">
                  <CheckIcon className="size-3.5" aria-hidden />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-white/40">Free plan included. No card needed to start.</p>
      </aside>
      <main className="flex flex-col items-center justify-center gap-8 bg-muted/30 p-6">
        <Link href="/" aria-label="Statwide home" className="lg:hidden">
          <Logo className="text-lg" />
        </Link>
        {children}
      </main>
    </div>
  );
}
