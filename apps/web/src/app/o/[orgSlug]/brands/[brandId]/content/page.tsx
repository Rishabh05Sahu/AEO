import { listContentDocuments } from "@acknowleg/domain/content";
import { can } from "@acknowleg/tenancy";
import type { Metadata } from "next";
import { loadBrand } from "@/modules/brands/load-brand";
import { BriefForm } from "@/modules/content/components/brief-form";
import { ConnectionsCard } from "@/modules/content/components/connections-card";
import { DocumentTable } from "@/modules/content/components/document-table";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

export const metadata: Metadata = { title: "Content" };

export default async function ContentPage({
  params,
  searchParams,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/content">) {
  const { orgSlug, brandId } = await params;
  const query = await searchParams;
  const shopifyResult = typeof query.shopify === "string" ? query.shopify : null;
  const shopifyReason = typeof query.reason === "string" ? query.reason : null;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const data = await listContentDocuments(ctx, brand.id);
  const basePath = `/o/${orgSlug}/brands/${brand.id}/content`;
  const writing = data.documents.some((d) => d.generationStatus === "queued" || d.generationStatus === "running");

  return (
    <div className="space-y-6">
      {shopifyResult === "connected" ? (
        <p className="rounded-md border border-emerald-500 p-3 text-sm" role="status">
          Shopify store connected. Approved content can now be published to it, and its products can be synced.
        </p>
      ) : null}
      {shopifyResult === "failed" ? (
        <p className="rounded-md border border-red-500 p-3 text-sm" role="alert">
          Shopify was not connected: {shopifyReason ?? "the connection could not be verified"}.
        </p>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Content</CardTitle>
          <CardDescription>
            Briefs and drafts for pages AI assistants can quote. Drafts are written by an AI model from your claims
            (Facts tab) and, for comparisons, measured competitor data; numbers not found in that evidence are flagged.
            Scores are rule-based checks, not predictions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {writing ? <AutoRefresh /> : null}
          <DocumentTable basePath={basePath} documents={data.documents} />
        </CardContent>
      </Card>
      {can(ctx, "content:write") ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New brief</CardTitle>
            {data.writerAvailable ? null : (
              <CardDescription>No AI model is configured, so drafts must be written by hand.</CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <BriefForm orgSlug={orgSlug} brandId={brand.id} prompts={data.prompts} competitors={data.competitors} />
          </CardContent>
        </Card>
      ) : null}
      <ConnectionsCard orgSlug={orgSlug} brandId={brand.id} data={data} canManage={can(ctx, "integration:manage")} />
    </div>
  );
}
