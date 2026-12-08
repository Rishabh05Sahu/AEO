import { listBrands } from "@acknowleg/domain/brands";
import { BarChart3Icon } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireTenant } from "@/server/tenant";
import { EmptyState } from "@/shared/components/empty-state";
import { PageHeader } from "@/shared/components/page-header";
import { Button } from "@/shared/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

export const metadata: Metadata = { title: "AI visibility" };

/** Entry point for AI visibility: goes straight to the brand when there is only one. */
export default async function VisibilityIndexPage({ params }: PageProps<"/o/[orgSlug]/visibility">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  const brands = await listBrands(ctx);
  const [only] = brands;
  if (brands.length === 1 && only) redirect(`/o/${orgSlug}/brands/${only.id}` as Route);

  return (
    <>
      <PageHeader title="AI visibility" description="Choose a brand to see how AI answer engines present it." />
      {brands.length === 0 ? (
        <EmptyState
          icon={BarChart3Icon}
          title="Add a brand first"
          description="Visibility is measured per brand against its competitors and prompts."
          action={
            <Button asChild>
              <Link href={`/o/${orgSlug}/brands/new` as Route}>Add brand</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {brands.map((brand) => (
            <Link key={brand.id} href={`/o/${orgSlug}/brands/${brand.id}` as Route}>
              <Card className="transition-colors hover:bg-accent">
                <CardHeader>
                  <CardTitle className="text-base">{brand.name}</CardTitle>
                  <CardDescription>{brand.domain}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
