import { getSharedReport, reportDomainOrganization, type SharedReport } from "@statwide/domain/client-reports";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";

/**
 * A17: on an agency's own domain the link must belong to that agency; an unverified or unknown
 * domain shows nothing.
 */
const load = cache(async (token: string) => {
  const host = ((await headers()).get("host") ?? "").toLowerCase();
  const app = URL.parse(process.env.APP_URL ?? "")?.host;
  if (!app || !host || host === app || /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return getSharedReport(token);
  const organizationId = await reportDomainOrganization(host);
  return organizationId ? getSharedReport(token, new Date(), { organizationId }) : null;
});
const pct = (v: number) => `${Math.round(v * 100)}%`;
// A16: A4/Letter output keeps the brand colours and never splits a table row or section.
const PRINT_CSS = `@page { margin: 14mm } @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact } section, tr, li { break-inside: avoid } }`;
const ENGINE: Record<string, string> = {
  openai: "ChatGPT",
  gemini: "Gemini",
  perplexity: "Perplexity",
  anthropic: "Claude",
};

/** White-label: the agency's name only, never the product's; never indexed or sent as a referrer. */
export async function generateMetadata({ params }: PageProps<"/r/[token]">): Promise<Metadata> {
  const report = await load((await params).token);
  return {
    title: { absolute: report ? `${report.brandName} · AI visibility report · ${report.branding.name}` : "Report" },
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

function money(revenue: Record<string, string>): string {
  const parts = Object.entries(revenue).map(
    ([currency, micros]) =>
      `${currency} ${(Number(BigInt(micros) / 10_000n) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  );
  return parts.join(" + ") || "none";
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      {note ? <p className="text-xs text-neutral-500">{note}</p> : null}
    </div>
  );
}

function Results({ r }: { r: NonNullable<SharedReport["results"]> }) {
  return (
    <section aria-label="Results from AI assistants" className="space-y-3">
      <h2 className="text-lg font-semibold">From AI assistants to your business</h2>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Visits from AI assistants" value={r.visits.toLocaleString("en-US")} />
        <Stat label="Leads" value={r.leads.toLocaleString("en-US")} />
        <Stat label="Orders" value={r.orders.toLocaleString("en-US")} />
        <Stat label="Revenue" value={money(r.revenue)} />
      </div>
    </section>
  );
}

export default async function SharedReportPage({ params }: PageProps<"/r/[token]">) {
  const report = await load((await params).token);
  if (!report) notFound();
  const accent = report.branding.color ?? "#111111";
  const brand = report.entities.find((e) => e.isBrand);
  const others = report.entities.filter((e) => !e.isBrand).sort((a, b) => b.mentionRate - a.mentionRate);

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-4 py-10 text-neutral-900 print:max-w-none print:px-0 print:py-0">
      <style>{PRINT_CSS}</style>
      <header className="flex items-center gap-4 border-b-4 pb-4" style={{ borderColor: accent }}>
        {report.branding.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- external agency logo, https only
          <img
            src={report.branding.logoUrl}
            alt={report.branding.name}
            className="h-10 w-auto"
            referrerPolicy="no-referrer"
          />
        ) : null}
        <div>
          <p className="text-sm font-medium" style={{ color: accent }}>
            {report.branding.name}
          </p>
          <h1 className="text-2xl font-semibold">{report.brandName}: AI visibility report</h1>
          <p className="text-sm text-neutral-500">
            Last {report.days} days, from the AI answers collected for tracked questions.
          </p>
        </div>
        <div className="ml-auto">
          <PrintButton />
        </div>
      </header>

      {report.totalAnswers === 0 ? (
        <p className="text-neutral-600">No AI answers were collected in this period yet.</p>
      ) : (
        <>
          <section aria-label="Summary" className="grid gap-3 sm:grid-cols-3">
            <Stat label="AI answers analysed" value={report.totalAnswers.toLocaleString("en-US")} />
            <Stat label={`Answers mentioning ${report.brandName}`} value={brand ? pct(brand.mentionRate) : "0%"} />
            <Stat
              label="Share of voice"
              value={brand ? pct(brand.shareOfVoice) : "0%"}
              note={brand?.averagePosition ? `average position ${brand.averagePosition.toFixed(1)}` : undefined}
            />
          </section>

          <section aria-label="By AI assistant" className="space-y-2">
            <h2 className="text-lg font-semibold">By AI assistant</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-neutral-500">
                  <th className="py-2">Assistant</th>
                  <th className="py-2 text-right">Answers</th>
                  <th className="py-2 text-right">Mention {report.brandName}</th>
                </tr>
              </thead>
              <tbody>
                {report.engines.map((e) => (
                  <tr key={e.engine} className="border-b">
                    <td className="py-2">{ENGINE[e.engine] ?? e.engine}</td>
                    <td className="py-2 text-right tabular-nums">{e.answers.toLocaleString("en-US")}</td>
                    <td className="py-2 text-right tabular-nums">{pct(e.mentionRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {others.length ? (
            <section aria-label="Compared with competitors" className="space-y-2">
              <h2 className="text-lg font-semibold">Compared with competitors</h2>
              <ul className="space-y-2 text-sm">
                {[brand, ...others]
                  .filter((e) => e !== undefined)
                  .map((e) => (
                    <li key={e.name} className="grid grid-cols-[10rem_1fr_3rem] items-center gap-3">
                      <span className={e.isBrand ? "font-semibold" : ""}>{e.name}</span>
                      <span className="h-2 rounded bg-neutral-100">
                        <span
                          className="block h-2 rounded"
                          style={{ width: pct(e.mentionRate), background: e.isBrand ? accent : "#a3a3a3" }}
                        />
                      </span>
                      <span className="text-right tabular-nums">{pct(e.mentionRate)}</span>
                    </li>
                  ))}
              </ul>
            </section>
          ) : null}

          {report.topDomains.length ? (
            <section aria-label="Most cited sources" className="space-y-2">
              <h2 className="text-lg font-semibold">Sources AI assistants cite most</h2>
              <ol className="list-decimal pl-5 text-sm">
                {report.topDomains.map((d) => (
                  <li key={d.domain}>
                    {d.domain} <span className="text-neutral-500">({d.citations})</span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </>
      )}

      {report.results ? <Results r={report.results} /> : null}

      <footer className="border-t pt-4 text-xs text-neutral-500">
        Prepared by {report.branding.name}. Figures are measured, not estimated: visibility from AI answers collected
        for tracked questions, visits and orders from the site and store.
      </footer>
    </main>
  );
}
