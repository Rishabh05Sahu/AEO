import Link from "next/link";
import type { ReactNode } from "react";
import { companyDetails, LEGAL_UPDATED } from "./company";

export function MarketingHeader() {
  const { product } = companyDetails();
  return (
    <header className="border-b">
      <nav className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-4 text-sm" aria-label="Main">
        <Link href="/" className="text-base font-semibold tracking-tight">
          {product}
        </Link>
        <Link href="/pricing" className="text-muted-foreground hover:text-foreground">
          Pricing
        </Link>
        <span className="flex-1" />
        <Link href="/sign-in" className="text-muted-foreground hover:text-foreground">
          Sign in
        </Link>
        <Link href="/sign-up" className="rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground">
          Get started free
        </Link>
      </nav>
    </header>
  );
}

export function MarketingFooter() {
  const { product, legalName } = companyDetails();
  return (
    <footer className="mt-16 border-t">
      <div className="mx-auto flex max-w-5xl flex-wrap gap-x-6 gap-y-2 px-4 py-8 text-sm text-muted-foreground">
        <span>© 2026 {legalName ?? product}</span>
        <Link href="/pricing">Pricing</Link>
        <Link href="/terms">Terms of service</Link>
        <Link href="/privacy">Privacy policy</Link>
        <Link href="/refunds">Refund policy</Link>
        <Link href="/contact">Contact</Link>
        <span className="w-full text-xs">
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
