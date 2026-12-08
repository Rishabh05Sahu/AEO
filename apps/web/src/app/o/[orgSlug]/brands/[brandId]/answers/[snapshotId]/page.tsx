import { getAnswerEvidence } from "@acknowleg/domain/visibility";
import { ArrowLeftIcon } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadBrand, orNotFound } from "@/modules/brands/load-brand";
import { collectionMethodLabel } from "@/modules/visibility/collection-method";
import { AnswerChangeNotice } from "@/modules/visibility/components/answer-change-notice";
import { AnswerSentimentList } from "@/modules/visibility/components/answer-sentiment";
import { AnswerMentions, AnswerSources } from "@/modules/visibility/components/answer-sources";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Answer evidence" };

export default async function AnswerPage({ params }: PageProps<"/o/[orgSlug]/brands/[brandId]/answers/[snapshotId]">) {
  const { orgSlug, brandId, snapshotId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const answer = await orNotFound(() => getAnswerEvidence(ctx, snapshotId));
  if (answer.brandId !== brand.id) notFound();

  return (
    <div className="space-y-6">
      <Link
        href={`/o/${orgSlug}/brands/${brand.id}` as Route}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden /> Back to visibility
      </Link>

      <AnswerChangeNotice change={answer.change} brandName={brand.name} basePath={`/o/${orgSlug}/brands/${brand.id}`} />

      <Card>
        <CardHeader>
          <CardDescription>Prompt</CardDescription>
          <CardTitle className="text-lg">{answer.promptRun.prompt.text}</CardTitle>
          <div className="flex flex-wrap gap-2 pt-2 text-xs">
            <Badge variant="outline">{answer.engine}</Badge>
            <Badge variant="outline">{answer.model}</Badge>
            <Badge variant={answer.collectionMethod === "fixture" ? "destructive" : "outline"}>
              {collectionMethodLabel(answer.collectionMethod)}
            </Badge>
            <Badge variant="outline">Location: {answer.country}</Badge>
            <Badge variant="outline">Collected {formatDateTime(answer.collectedAt)}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{answer.answerText}</p>
          {answer.providerResponseId ? (
            <p className="mt-4 text-xs text-muted-foreground">Provider response ID: {answer.providerResponseId}</p>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Brands mentioned</CardTitle>
            <CardDescription>In order of first appearance in the answer.</CardDescription>
          </CardHeader>
          <CardContent>
            <AnswerMentions mentions={answer.mentions} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sentiment</CardTitle>
            <CardDescription>How this answer portrays each company, with the sentence it is based on.</CardDescription>
          </CardHeader>
          <CardContent>
            <AnswerSentimentList sentiments={answer.sentiments} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sources</CardTitle>
            <CardDescription>
              {answer.searchQueries.length ? `Searched: ${answer.searchQueries.join(" · ")}` : "Sources used."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AnswerSources citations={answer.citations} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
