"use server";

import { archiveSkill, createSkill, saveSkillVersion } from "@acknowleg/domain/skills";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const path = (orgSlug: string) => `/o/${orgSlug}/skills`;

export async function createSkillAction(orgSlug: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  return runAction("skills.create", async () => {
    await createSkill(ctx, { name: form.get("name"), kind: form.get("kind"), body: form.get("body") });
    revalidatePath(path(orgSlug));
    return "Skill created";
  });
}

export async function copyLibrarySkillAction(orgSlug: string, libraryKey: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("skills.copy", async () => {
    await createSkill(ctx, { libraryKey });
    revalidatePath(path(orgSlug));
    return "Added to your skills";
  });
}

export async function saveSkillVersionAction(orgSlug: string, skillId: string, _prev: ActionState, form: FormData) {
  const ctx = await requireTenant(orgSlug);
  return runAction("skills.version", async () => {
    const version = await saveSkillVersion(ctx, skillId, { body: form.get("body") });
    revalidatePath(path(orgSlug));
    return `Saved version ${version.number}`;
  });
}

export async function archiveSkillAction(orgSlug: string, skillId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("skills.archive", async () => {
    await archiveSkill(ctx, skillId);
    revalidatePath(path(orgSlug));
    return "Skill archived";
  });
}
