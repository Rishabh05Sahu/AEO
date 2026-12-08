import { getContentDocument, markdownToHtml } from "@acknowleg/domain/content";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { deleteDocumentAction, generateDraftAction, saveVersionAction } from "@/modules/content/actions";
import { STATUS_LABEL } from "@/modules/content/components/document-table";
import { DraftEditor } from "@/modules/content/components/draft-editor";
import { PublishPanel } from "@/modules/content/components/publish-panel";
import { ReviewPanel } from "@/modules/content/components/review-panel";
import { ScorePanel } from "@/modules/content/components/score-panel";
import { VersionsList } from "@/modules/content/components/versions-list";
import { ActionButton } from "@/shared/components/action-button";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { ConfirmActionButton } from "@/shared/components/confirm-action-button";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

export const metadata: Metadata = { title: "Content" };

export default async function DocumentPage({
  params,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/content/[documentId]">) {
  const { orgSlug, brandId, documentId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const data = await getContentDocument(ctx, brand.id, documentId);
  const { document, versions } = data;
  const latest = versions[0];
  const canWrite = can(ctx, "content:write");
  const writing = document.generationStatus === "queued" || document.generationStatus === "running";
  const publishing = data.publications.some((p) => p.status === "queued" || p.status === "running");
  const back = `/o/${orgSlug}/brands/${brand.id}/content`;
  // Reload the editor for AI drafts and restores, not for its own saves (keeps its success message).
  const editorKey = versions.find((v) => v.origin !== "edited")?.id ?? "manual";

  return (
    <div className="space-y-6">
      {writing || publishing ? <AutoRefresh /> : null}
      <Link href={back as Route} className="text-sm underline">
        Back to content
      </Link>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            {document.title} <Badge variant="outline">{STATUS_LABEL[document.status]}</Badge>
          </CardTitle>
          <CardDescription>
            {document.type}
            {data.competitor ? ` vs ${data.competitor.name}` : ""}
            {document.brief.audience ? ` · for ${document.brief.audience}` : ""}
            {data.questions.length ? ` · answers: ${data.questions.join(" · ")}` : ""}
          </CardDescription>
          {canWrite ? (
            <CardAction className="flex gap-2">
              {data.writerAvailable ? (
                <ActionButton
                  size="sm"
                  variant="outline"
                  disabled={writing}
                  action={generateDraftAction.bind(null, orgSlug, brand.id, document.id)}
                >
                  {latest ? "Write a new AI draft" : "Write AI draft"}
                </ActionButton>
              ) : null}
              <ConfirmActionButton
                size="sm"
                label="Delete"
                confirmLabel="Delete"
                question="Delete this document?"
                action={deleteDocumentAction.bind(null, orgSlug, brand.id, document.id)}
              />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {writing ? (
            <p role="status">Writing a draft from your claims{data.competitor ? " and competitor data" : ""}…</p>
          ) : null}
          {document.generationStatus === "failed" ? (
            <p className="text-red-600" role="alert">
              The draft could not be written: {document.generationError}
            </p>
          ) : null}
          {document.evidence.length ? (
            <details>
              <summary className="cursor-pointer text-muted-foreground">
                Evidence the last AI draft could use ({document.evidence.length} items)
              </summary>
              <ul className="mt-2 space-y-1">
                {document.evidence.map((e) => (
                  <li key={e.id}>
                    [{e.id}] {e.text}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{latest ? `Draft · v${latest.number}` : "Draft"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {canWrite ? (
              <DraftEditor
                key={editorKey}
                action={saveVersionAction.bind(null, orgSlug, brand.id, document.id)}
                body={latest?.body ?? ""}
                metaDescription={latest?.metaDescription ?? ""}
              />
            ) : null}
            {latest ? (
              <details open={!canWrite}>
                <summary className="cursor-pointer text-sm text-muted-foreground">Preview of v{latest.number}</summary>
                {/* markdownToHtml escapes all source HTML and only emits a fixed set of tags. */}
                <article
                  className="prose prose-sm dark:prose-invert mt-3 max-w-none [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_p]:my-2 [&_ul]:list-disc"
                  dangerouslySetInnerHTML={{ __html: markdownToHtml(latest.body) }}
                />
              </details>
            ) : (
              <p className="text-sm text-muted-foreground">No draft yet.</p>
            )}
          </CardContent>
        </Card>
        <div className="space-y-6">
          {latest ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Optimization</CardTitle>
              </CardHeader>
              <CardContent>
                <ScorePanel score={latest.score} flags={latest.flags} />
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Review</CardTitle>
            </CardHeader>
            <CardContent>
              <ReviewPanel
                orgSlug={orgSlug}
                brandId={brand.id}
                data={data}
                canWrite={canWrite}
                canApprove={can(ctx, "content:approve")}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Publish</CardTitle>
            </CardHeader>
            <CardContent>
              <PublishPanel orgSlug={orgSlug} brandId={brand.id} data={data} canPublish={can(ctx, "content:publish")} />
            </CardContent>
          </Card>
          {versions.length ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Versions</CardTitle>
              </CardHeader>
              <CardContent>
                <VersionsList
                  orgSlug={orgSlug}
                  brandId={brand.id}
                  documentId={document.id}
                  versions={versions}
                  approvedVersionId={document.approvedVersionId}
                  canWrite={canWrite}
                />
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
