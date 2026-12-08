import { getConversation, MAX_MESSAGES_PER_CONVERSATION } from "@acknowleg/domain/analyst";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { followUpAction } from "@/modules/analyst/actions";
import { AnswerView } from "@/modules/analyst/components/answer-view";
import { QuestionForm } from "@/modules/analyst/components/question-form";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";

export const metadata: Metadata = { title: "Analyst" };

export default async function ConversationPage({
  params,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/analyst/[conversationId]">) {
  const { orgSlug, brandId, conversationId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const conversation = await getConversation(ctx, conversationId);
  const pending = conversation.messages.some((m) => m.status === "queued" || m.status === "running");
  const full = conversation.messages.length >= MAX_MESSAGES_PER_CONVERSATION;

  return (
    <div className="space-y-6">
      {pending ? <AutoRefresh /> : null}
      <Link href={`/o/${orgSlug}/brands/${brand.id}/analyst` as Route} className="text-sm underline">
        All conversations
      </Link>
      {conversation.messages.map((m) => (
        <Card key={m.id}>
          <CardHeader>
            <CardTitle className="text-base">{m.question}</CardTitle>
          </CardHeader>
          <CardContent>
            <AnswerView orgSlug={orgSlug} brandId={brand.id} message={m} canPlan={can(ctx, "project:write")} />
          </CardContent>
        </Card>
      ))}
      {conversation.available && !pending && !full ? (
        <QuestionForm
          action={followUpAction.bind(null, orgSlug, brand.id, conversation.id)}
          label="Follow-up question"
        />
      ) : null}
      {full ? <p className="text-sm text-muted-foreground">This conversation is full; start a new one.</p> : null}
    </div>
  );
}
