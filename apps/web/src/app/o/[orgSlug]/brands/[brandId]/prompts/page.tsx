import { getPromptDiscovery, getPromptTopics, listPrompts } from "@acknowleg/domain/prompts";
import { can } from "@acknowleg/tenancy";
import { MessageSquareTextIcon } from "lucide-react";
import type { Metadata } from "next";
import { loadBrand } from "@/modules/brands/load-brand";
import { createPromptAction } from "@/modules/prompts/actions";
import { PromptDiscoveryCard } from "@/modules/prompts/components/prompt-discovery-card";
import { PromptForm } from "@/modules/prompts/components/prompt-form";
import { PromptListTable } from "@/modules/prompts/components/prompt-list-table";
import { PromptTopicsCard } from "@/modules/prompts/components/prompt-topics-card";
import { EmptyState } from "@/shared/components/empty-state";

export const metadata: Metadata = { title: "Prompts" };

export default async function PromptsPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/prompts">) {
  const { orgSlug, brandId } = await params;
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
