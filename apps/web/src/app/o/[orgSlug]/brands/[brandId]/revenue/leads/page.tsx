import { AI_TOUCHES, getFollowUpSettings, getLeadRouting, listLeads } from "@statwide/domain/leads";
import { can } from "@statwide/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { loadBrand } from "@/modules/brands/load-brand";
import { FollowUpCard } from "@/modules/revenue/components/follow-up-card";
import { LeadsTable } from "@/modules/revenue/components/leads-table";
import { RoutingCard } from "@/modules/revenue/components/routing-card";
import { RevenueNav } from "@/modules/revenue/components/revenue-nav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

export const metadata: Metadata = { title: "Leads" };

const TOUCH_LABEL = { direct: "From an AI assistant", assisted: "AI-assisted", none: "No AI seen" } as const;

export default async function LeadsPage({
  params,
  searchParams,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/revenue/leads">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  if (!can(ctx, "revenue:read")) forbidden();
  const query = await searchParams;
  const filter = {
    days: Number(query.days) || 90,
    ...(typeof query.ai === "string" && (AI_TOUCHES as readonly string[]).includes(query.ai)
      ? { aiTouch: query.ai }
      : {}),
    ...(query.owner === "me" || query.owner === "none" ? { owner: query.owner } : {}),
  };
  const [{ leads, counts }, followUp, routing] = await Promise.all([
    listLeads(ctx, brand.id, filter),
    getFollowUpSettings(ctx, brand.id),
    getLeadRouting(ctx, brand.id),
  ]);
  const base = `/o/${orgSlug}/brands/${brand.id}/revenue`;
  const filterHref = (ai?: string) => `${base}/leads${ai ? `?ai=${ai}` : ""}` as Route;
  const ownerHref = (owner: string) => `${base}/leads?owner=${owner}` as Route;
  const exportHref = `${base}/leads/export${filter.aiTouch ? `?ai=${filter.aiTouch}` : ""}`;

  return (
    <div className="space-y-6">
      <RevenueNav base={base} current="leads" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Leads from your website</CardTitle>
          <CardDescription>
            Form submissions from the last {filter.days} days, newest first. <strong>From an AI assistant</strong>: the
            visit that sent the form came from ChatGPT, Gemini, Perplexity or another assistant.{" "}
            <strong>AI-assisted</strong>: an earlier visit within the lookback did. Visitors with Do Not Track have no
            visit history and show as not tracked.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filter leads">
            <Link
              href={filterHref()}
              aria-current={!filter.aiTouch && !filter.owner ? "page" : undefined}
              className="rounded-md border px-2 py-0.5 aria-[current=page]:bg-muted"
            >
              All
            </Link>
            {AI_TOUCHES.map((t) => (
              <Link
                key={t}
                href={filterHref(t)}
                aria-current={filter.aiTouch === t ? "page" : undefined}
                className="rounded-md border px-2 py-0.5 aria-[current=page]:bg-muted"
              >
                {TOUCH_LABEL[t]} ({counts[t]})
              </Link>
            ))}
            {(["me", "none"] as const).map((o) => (
              <Link
                key={o}
                href={ownerHref(o)}
                aria-current={filter.owner === o ? "page" : undefined}
                className="rounded-md border px-2 py-0.5 aria-[current=page]:bg-muted"
              >
                {o === "me" ? "My leads" : "Unassigned"}
              </Link>
            ))}
            <a href={exportHref} className="ml-auto rounded-md border px-2 py-0.5" download>
              Download CSV
            </a>
          </nav>
          <LeadsTable
            orgSlug={orgSlug}
            brandId={brand.id}
            leads={leads}
            canUpdate={can(ctx, "lead:manage")}
            canDelete={can(ctx, "revenue:manage")}
            owners={routing.owners}
          />
        </CardContent>
      </Card>
      <RoutingCard
        orgSlug={orgSlug}
        brandId={brand.id}
        site={routing.site}
        owners={routing.owners}
        canManage={can(ctx, "revenue:manage")}
      />
      <FollowUpCard orgSlug={orgSlug} brandId={brand.id} settings={followUp} canManage={can(ctx, "revenue:manage")} />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Capture leads from your forms</CardTitle>
          <CardDescription>
            With the tracking script on the page (see Attribution), add <code>data-lead-form</code> to any form. The
            form keeps working as before; a copy of the submission arrives here with its source, and members with
            revenue access get an email alert (if email is set up).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs" aria-label="Lead form example">
            {`<form data-lead-form="Contact" action="/your-handler" method="post">
  <input type="email" name="email" required>
  <input name="name"> <input type="tel" name="phone"> <input name="company">
  <textarea name="message"></textarea>
  <button>Send</button>
</form>`}
          </pre>
          <p className="text-muted-foreground">
            Custom or JavaScript forms can call{" "}
            <code>agp.lead({`{ email, name, phone, company, message, form: "Demo request" }`})</code>. Password, payment
            card, ID-number and token fields are never read, and a hidden spam trap is added to marked forms.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
