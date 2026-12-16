import { getAgencyOverview } from "@statwide/domain/client-reports";
import {
  ArrowRightIcon,
  MessageSquareTextIcon,
  MousePointerClickIcon,
  TagIcon,
  TargetIcon,
  UsersIcon,
} from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { BrandCard } from "@/modules/organizations/components/brand-card";
import { GettingStarted } from "@/modules/organizations/components/getting-started";
import { requireUser } from "@/server/session";
import { requireTenant } from "@/server/tenant";
import { Button } from "@/shared/components/ui/button";
import { StatTile } from "@/shared/components/stat-tile";

export const metadata: Metadata = { title: "Home" };

const pct = (v: number) => `${Math.round(v * 100)}%`;
const sum = (values: (number | null)[]) =>
  values.some((v) => v !== null) ? values.reduce<number>((t, v) => t + (v ?? 0), 0) : null;

/** Workspace home: every brand's last 30 days, from measured data only, and the next step for each. */
export default async function HomePage({ params }: PageProps<"/o/[orgSlug]">) {
  const { orgSlug } = await params;
  const [user, ctx] = await Promise.all([requireUser(), requireTenant(orgSlug)]);
  const rows = await getAgencyOverview(user.id, new Date(), { organizationId: ctx.organizationId });
  const answers = rows.reduce((t, r) => t + r.answers, 0);
  const mentioned = rows.reduce((t, r) => t + (r.mentionRate ?? 0) * r.answers, 0);
  const firstName = user.name.split(" ")[0] || user.name;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">{ctx.organizationName}</p>
          <h1 className="text-3xl font-semibold tracking-tight">Welcome back, {firstName}</h1>
          <p className="text-sm text-muted-foreground">You are signed in as {ctx.role}.</p>
        </div>
        {rows.length > 0 ? (
          <Button asChild variant="outline">
            <Link href={`/o/${orgSlug}/brands/new` as Route}>Add brand</Link>
          </Button>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <GettingStarted orgSlug={orgSlug} />
      ) : (
        <>
          <section aria-label="Last 30 days" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatTile label="Brands" value={rows.length} icon={TagIcon} />
            <StatTile
              label="AI answers"
              value={answers.toLocaleString()}
              hint="Collected, last 30 days"
              icon={MessageSquareTextIcon}
            />
            <StatTile
              label="Mention rate"
              value={answers ? pct(mentioned / answers) : null}
              hint="Answers that name your brand"
              icon={TargetIcon}
            />
            <StatTile
              label="AI visits"
              value={sum(rows.map((r) => r.aiVisits))?.toLocaleString() ?? null}
              hint="From AI assistants"
              icon={MousePointerClickIcon}
            />
            <StatTile
              label="AI leads"
              value={sum(rows.map((r) => r.aiLeads))?.toLocaleString() ?? null}
              hint="Excluding spam"
              icon={UsersIcon}
            />
          </section>
          <section aria-labelledby="brands-heading" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="brands-heading" className="text-lg font-semibold">
                Your brands
              </h2>
              <Link
                href={`/o/${orgSlug}/brands` as Route}
                className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
              >
                Manage <ArrowRightIcon className="size-3.5" aria-hidden />
              </Link>
            </div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {rows.map((row) => (
                <BrandCard key={row.brandId} orgSlug={orgSlug} row={row} />
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}
