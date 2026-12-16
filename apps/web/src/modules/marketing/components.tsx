import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/shared/components/logo";
import { companyDetails, LEGAL_UPDATED } from "./company";

export function MarketingHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[oklch(0.16_0.03_275)]/85 text-white backdrop-blur-md">
      <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3 text-sm" aria-label="Main">
        <Link href="/" aria-label="Statwide home">
          <Logo className="text-base" />
        </Link>
        <div className="hidden items-center gap-6 text-white/70 md:flex">
          <Link href="/#features" className="hover:text-white">
            Product
          </Link>
          <Link href="/#how-it-works" className="hover:text-white">
            How it works
          </Link>
          <Link href="/pricing" className="hover:text-white">
            Pricing
          </Link>
          <Link href="/#faq" className="hover:text-white">
            FAQ
          </Link>
        </div>
        <span className="flex-1" />
        <Link href="/sign-in" className="text-white/70 hover:text-white">
          Sign in
        </Link>
        <Link
          href="/sign-up"
          className="rounded-full bg-white px-4 py-1.5 font-medium text-[oklch(0.2_0.05_275)] shadow-sm transition hover:bg-white/90"
        >
          Get started free
        </Link>
      </nav>
    </header>
  );
}

export function MarketingFooter() {
  const { product, legalName } = companyDetails();
  return (
    <footer className="border-t bg-muted/30">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 text-sm md:grid-cols-[1.5fr_1fr_1fr]">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-xs text-muted-foreground">
            See how AI assistants answer your buyers, fix what they get wrong, and measure the revenue.
          </p>
        </div>
        <div className="grid content-start gap-2 text-muted-foreground">
          <p className="font-medium text-foreground">Product</p>
          <Link href="/#features" className="hover:text-foreground">
            Features
          </Link>
          <Link href="/pricing" className="hover:text-foreground">
            Pricing
          </Link>
          <Link href="/contact" className="hover:text-foreground">
            Contact
          </Link>
        </div>
        <div className="grid content-start gap-2 text-muted-foreground">
          <p className="font-medium text-foreground">Legal</p>
          <Link href="/terms" className="hover:text-foreground">
            Terms of service
          </Link>
          <Link href="/privacy" className="hover:text-foreground">
            Privacy policy
          </Link>
          <Link href="/refunds" className="hover:text-foreground">
            Refund policy
          </Link>
        </div>
      </div>
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 border-t px-4 py-5 text-xs text-muted-foreground">
        <span>© 2026 {legalName ?? product}</span>
        <span>
          Payments are processed by Paddle.com, our merchant of record, which handles billing, invoices and sales tax.
        </span>
      </div>
    </footer>
  );
}

/** Shows which business details are still unset; never rendered once they are configured. */
export function MissingDetails() {
  const { missing } = companyDetails();
  if (missing.length === 0) return null;
  return (
    <p role="note" className="rounded-md border border-amber-500 p-3 text-sm">
      Business details not configured yet: {missing.join(", ")}.
    </p>
  );
}

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-10 text-sm leading-6 [&_h2]:pt-4 [&_h2]:text-base [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">Last updated {LEGAL_UPDATED}</p>
      <MissingDetails />
      {children}
    </article>
  );
}
