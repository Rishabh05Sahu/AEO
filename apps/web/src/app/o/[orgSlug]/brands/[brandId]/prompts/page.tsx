import { getPromptDiscovery, getPromptTopics, listPrompts } from "@statwide/domain/prompts";
import { can } from "@statwide/tenancy";
import { MessageSquareTextIcon } from "lucide-react";
import type { Metadata } from "next";
import { loadBrand } from "@/modules/brands/load-brand";
import { SearchDemandCard } from "@/modules/google/search-demand-card";
import { createPromptAction } from "@/modules/prompts/actions";
import { PromptDiscoveryCard } from "@/modules/prompts/components/prompt-discovery-card";
import { PromptForm } from "@/modules/prompts/components/prompt-form";
import { PromptListTable } from "@/modules/prompts/components/prompt-list-table";
import { PromptTopicsCard } from "@/modules/prompts/components/prompt-topics-card";
import { EmptyState } from "@/shared/components/empty-state";

export const metadata: Metadata = { title: "Prompts" };

export default async function PromptsPage({
  params,
  searchParams,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/prompts">) {
  const { orgSlug, brandId } = await params;
  const query = await searchParams;
  const notice = {
    ...(typeof query.google === "string" ? { google: query.google } : {}),
    ...(typeof query.reason === "string" ? { reason: query.reason } : {}),
  };
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const [prompts, discovery, topics] = await Promise.all([
    listPrompts(ctx, brand.id),
    getPromptDiscovery(ctx, brand.id),
    getPromptTopics(ctx, brand.id),
  ]);
  const canWrite = can(ctx, "prompt:write");

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Prompts are the questions potential customers ask AI assistants. Active prompts run each time you start
        monitoring.
      </p>
      {canWrite ? <PromptForm action={createPromptAction.bind(null, orgSlug, brand.id)} /> : null}
      <PromptDiscoveryCard
        orgSlug={orgSlug}
        brandId={brand.id}
        defaultCategory={brand.description ?? ""}
        discovery={discovery}
        canWrite={canWrite}
      />
      <SearchDemandCard ctx={ctx} orgSlug={orgSlug} brandId={brand.id} notice={notice} />
      {prompts.length > 0 ? (
        <PromptTopicsCard
          orgSlug={orgSlug}
          brandId={brand.id}
          data={topics}
          promptCount={prompts.length}
          canWrite={canWrite}
        />
      ) : null}
      {prompts.length === 0 ? (
        <EmptyState
          icon={MessageSquareTextIcon}
          title="No prompts yet"
          description="Add the buying questions where you want to be recommended, or review suggested ones above."
        />
      ) : (
        <PromptListTable
          orgSlug={orgSlug}
          brandId={brand.id}
          prompts={prompts}
          topics={topics.topics}
          canWrite={canWrite}
        />
      )}
    </div>
  );
}
