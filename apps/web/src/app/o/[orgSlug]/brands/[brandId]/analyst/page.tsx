import { getAnalyst } from "@acknowleg/answer-engines";
import { listConversations } from "@acknowleg/domain/analyst";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { startConversationAction } from "@/modules/analyst/actions";
import { QuestionForm } from "@/modules/analyst/components/question-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Analyst" };

export default async function AnalystPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/analyst">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  if (!can(ctx, "analyst:use")) {
    return (
      <p className="text-sm text-muted-foreground">Viewers cannot use the analyst. Ask an admin for member access.</p>
    );
  }
  const conversations = await listConversations(ctx, brand.id);
  const available = getAnalyst() !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ask the analyst</CardTitle>
          <CardDescription>
            Answers come only from your organization&apos;s data, through read-only tools (visibility, prompts, answer
            search, opportunities, FactCheck, competitor pricing, content gaps, projects). Every paragraph cites the
            tool results it used, and statements or numbers those results do not support are removed. Your conversations
            are private to you. Each question uses up to 3 AI model calls from your monthly budget.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {available ? (
            <QuestionForm
              action={startConversationAction.bind(null, orgSlug, brand.id)}
              label="Question"
              placeholder="Why are we losing to our top competitor, and what should we do this week?"
            />
          ) : (
            <p className="text-sm text-muted-foreground">No AI model is configured for the analyst.</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your conversations</CardTitle>
        </CardHeader>
        <CardContent>
          {conversations.length ? (
            <ul className="divide-y rounded-lg border text-sm" aria-label="Conversations">
              {conversations.map((c) => (
                <li key={c.id} className="flex flex-wrap justify-between gap-2 p-2">
                  <Link
                    href={`/o/${orgSlug}/brands/${brand.id}/analyst/${c.id}` as Route}
                    className="underline-offset-4 hover:underline"
                  >
                    {c.title}
                  </Link>
                  <span className="text-xs text-muted-foreground">{formatDateTime(c.updatedAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No conversations yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
