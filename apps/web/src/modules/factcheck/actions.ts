"use server";

import {
  createClaim,
  deleteClaim,
  requestClaimCheck,
  setClaimActive,
  setIssueStatus,
} from "@acknowleg/domain/factcheck";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { getJobQueue } from "@/server/job-queue";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const factsPath = (orgSlug: string, brandId: string) => `/o/${orgSlug}/brands/${brandId}/facts`;
const optional = (value: FormDataEntryValue | null) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

export async function createClaimAction(
  orgSlug: string,
  brandId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("factcheck.claim_create", async () => {
    await createClaim(ctx, brandId, {
      type: form.get("type"),
      text: form.get("text"),
      sourceUrl: optional(form.get("sourceUrl")),
      verifiedAt: optional(form.get("verifiedAt")),
    });
    revalidatePath(factsPath(orgSlug, brandId));
    return "Claim added";
  });
}

export async function setClaimActiveAction(
  orgSlug: string,
  brandId: string,
  claimId: string,
  isActive: boolean,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("factcheck.claim_active", async () => {
    await setClaimActive(ctx, brandId, claimId, isActive);
    revalidatePath(factsPath(orgSlug, brandId));
    return isActive ? "Claim active again" : "Claim retired";
  });
}

export async function deleteClaimAction(
  orgSlug: string,
  brandId: string,
  claimId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("factcheck.claim_delete", async () => {
    await deleteClaim(ctx, brandId, claimId);
    revalidatePath(factsPath(orgSlug, brandId));
    return "Claim deleted";
  });
}

export async function setIssueStatusAction(
  orgSlug: string,
  brandId: string,
  issueId: string,
  status: "open" | "resolved" | "dismissed",
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("factcheck.issue_status", async () => {
    await setIssueStatus(ctx, brandId, issueId, { status });
    revalidatePath(factsPath(orgSlug, brandId));
    return status === "open" ? "Issue reopened" : `Issue ${status}`;
  });
}

export async function checkAnswersAction(orgSlug: string, brandId: string, _prev: ActionState): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("factcheck.check", async () => {
    await requestClaimCheck(ctx, getJobQueue(), brandId);
    revalidatePath(factsPath(orgSlug, brandId));
    return "Checking recent answers…";
  });
}
