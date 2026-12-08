"use server";

import { createOrganization, deleteOrganization, updateOrganization } from "@acknowleg/domain/organizations";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { requireUser } from "@/server/session";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

export async function createOrganizationAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  let slug = "";
  const state = await runAction("organization.create", async () => {
    const organization = await createOrganization(user.id, {
      name: form.get("name"),
      slug: form.get("slug") || undefined,
    });
    slug = organization.slug;
    return "Organization created";
  });
  if (state.status === "success") redirect(`/o/${slug}`);
  return state;
}

export async function updateOrganizationAction(
  orgSlug: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("organization.update", async () => {
    await updateOrganization(ctx, { name: form.get("name") });
    revalidatePath(`/o/${orgSlug}`, "layout");
    return "Organization updated";
  });
}

export async function deleteOrganizationAction(
  orgSlug: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  const state = await runAction("organization.delete", async () => {
    await deleteOrganization(ctx, form.get("confirmation"));
    return "Organization deleted";
  });
  if (state.status === "success") redirect("/");
  return state;
}
