"use server";

import {
  createConnection,
  createDocument,
  decideReview,
  deleteDocument,
  disconnectConnection,
  requestDraft,
  requestPublication,
  requestReview,
  restoreVersion,
  reverifyConnection,
  saveVersion,
} from "@acknowleg/domain/content";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const contentPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/content`;
const text = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
};
const lines = (form: FormData, key: string) => (text(form, key) ?? "").split("\n");

export async function createDocumentAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  let documentId = "";
  const state = await runAction("content.create", async () => {
    const document = await createDocument(ctx, brandId, {
      type: form.get("type"),
      title: form.get("title"),
      audience: text(form, "audience"),
      promptIds: form.getAll("promptIds"),
      questions: lines(form, "questions"),
      outline: lines(form, "outline"),
      competitorId: text(form, "competitorId"),
    });
    documentId = document.id;
    return "Brief created";
  });
  if (state.status === "success") redirect(`${contentPath(orgSlug, brandId)}/${documentId}` as Route);
  return state;
}

/** Shared shape of the document actions: run, then refresh the document and list pages. */
async function onDocument(
  orgSlug: string,
  brandId: string,
  documentId: string,
  name: string,
  body: (ctx: Awaited<ReturnType<typeof requireTenant>>) => Promise<string>,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction(name, async () => {
    const message = await body(ctx);
    revalidatePath(`${contentPath(orgSlug, brandId)}/${documentId}`);
    revalidatePath(contentPath(orgSlug, brandId));
    return message;
  });
}

export async function generateDraftAction(orgSlug: string, brandId: string, documentId: string, _prev: ActionState) {
  return onDocument(orgSlug, brandId, documentId, "content.generate", async (ctx) => {
    await requestDraft(ctx, getJobQueue(), brandId, documentId);
    return "Writing a draft…";
  });
}

export async function saveVersionAction(
  orgSlug: string,
  brandId: string,
  documentId: string,
  _prev: ActionState,
  form: FormData,
) {
  return onDocument(orgSlug, brandId, documentId, "content.save", async (ctx) => {
    const version = await saveVersion(ctx, brandId, documentId, {
      body: form.get("body"),
      metaDescription: form.get("metaDescription") ?? "",
    });
    return `Saved as version ${version.number}`;
  });
}

export async function restoreVersionAction(
  orgSlug: string,
  brandId: string,
  documentId: string,
  versionId: string,
  _prev: ActionState,
) {
  return onDocument(orgSlug, brandId, documentId, "content.restore", async (ctx) => {
    const version = await restoreVersion(ctx, brandId, documentId, versionId);
    return `Restored as version ${version.number}`;
  });
}

export async function requestReviewAction(orgSlug: string, brandId: string, documentId: string, _prev: ActionState) {
  return onDocument(orgSlug, brandId, documentId, "content.review_request", async (ctx) => {
    await requestReview(ctx, brandId, documentId);
    return "Review requested";
  });
}

export async function decideReviewAction(
  orgSlug: string,
  brandId: string,
  documentId: string,
  reviewId: string,
  _prev: ActionState,
  form: FormData,
) {
  return onDocument(orgSlug, brandId, documentId, "content.review_decide", async (ctx) => {
    const decision = form.get("decision");
    await decideReview(ctx, brandId, documentId, reviewId, { decision, comment: text(form, "comment") });
    return decision === "approved" ? "Approved" : "Changes requested";
  });
}

export async function publishAction(
  orgSlug: string,
  brandId: string,
  documentId: string,
  _prev: ActionState,
  form: FormData,
) {
  return onDocument(orgSlug, brandId, documentId, "content.publish", async (ctx) => {
    await requestPublication(ctx, getJobQueue(), brandId, documentId, {
      connectionId: form.get("connectionId"),
      mode: form.get("mode"),
      scheduledFor: text(form, "scheduledFor"),
      versionId: text(form, "versionId"),
    });
    return "Publishing…";
  });
}

export async function deleteDocumentAction(orgSlug: string, brandId: string, documentId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  const state = await runAction("content.delete", async () => {
    await deleteDocument(ctx, brandId, documentId);
    return "Deleted";
  });
  if (state.status === "success") redirect(contentPath(orgSlug, brandId) as Route);
  return state;
}

export async function createConnectionAction(orgSlug: string, brandId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  return runAction("content.cms_connect", async () => {
    await createConnection(ctx, getJobQueue(), brandId, {
      siteUrl: form.get("siteUrl"),
      username: form.get("username"),
      applicationPassword: form.get("applicationPassword"),
    });
    revalidatePath(contentPath(orgSlug, brandId));
    return "Connection added; checking it…";
  });
}

export async function reverifyConnectionAction(
  orgSlug: string,
  brandId: string,
  connectionId: string,
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("content.cms_verify", async () => {
    await reverifyConnection(ctx, getJobQueue(), brandId, connectionId);
    revalidatePath(contentPath(orgSlug, brandId));
    return "Checking the connection…";
  });
}

export async function disconnectConnectionAction(
  orgSlug: string,
  brandId: string,
  connectionId: string,
  _prev: ActionState,
) {
  const ctx = await requireTenant(orgSlug);
  return runAction("content.cms_disconnect", async () => {
    await disconnectConnection(ctx, brandId, connectionId);
    revalidatePath(contentPath(orgSlug, brandId));
    return "Disconnected; the stored password was deleted";
  });
}
