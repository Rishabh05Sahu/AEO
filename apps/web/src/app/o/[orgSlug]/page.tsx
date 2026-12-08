import { listBrands } from "@acknowleg/domain/brands";
import { listMembers } from "@acknowleg/domain/members";
import { ArrowRightIcon } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { requireTenant } from "@/server/tenant";
import { PageHeader } from "@/shared/components/page-header";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

export const metadata: Metadata = { title: "Home" };

/** Organization home. Shows only real workspace data; visibility metrics arrive with monitoring (Phase 2). */
export default async function HomePage({ params }: PageProps<"/o/[orgSlug]">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  const [brands, members] = await Promise.all([listBrands(ctx), listMembers(ctx)]);

  const stats = [
    { label: "Brands", value: brands.length, href: `/o/${orgSlug}/brands` },
    { label: "Team members", value: members.length, href: `/o/${orgSlug}/settings/team` },
  ];

  return (
    <>
      <PageHeader title={ctx.organizationName} description={`You are signed in as ${ctx.role}.`} />
      <div className="grid gap-4 sm:grid-cols-2">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardHeader>
              <CardDescription>{stat.label}</CardDescription>
              <CardTitle className="text-3xl tabular-nums">{stat.value}</CardTitle>
            </CardHeader>
            <CardContent>
              <Link href={stat.href as Route} className="text-sm text-primary hover:underline">
                View {stat.label.toLowerCase()}
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>
      {brands.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Get started</CardTitle>
            <CardDescription>
              Add the brand you want to track. AI visibility monitoring, competitors and prompts build on it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href={`/o/${orgSlug}/brands/new` as Route}>
                Add your first brand <ArrowRightIcon aria-hidden />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
