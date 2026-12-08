"use server";

import { changeMemberRole, removeMember } from "@acknowleg/domain/members";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

export async function changeMemberRoleAction(
  orgSlug: string,
  membershipId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("member.change_role", async () => {
    await changeMemberRole(ctx, { membershipId, role: form.get("role") });
    revalidatePath(`/o/${orgSlug}/settings/team`);
    return "Role updated";
  });
}

export async function removeMemberAction(
  orgSlug: string,
  membershipId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("member.remove", async () => {
    await removeMember(ctx, membershipId);
    revalidatePath(`/o/${orgSlug}/settings/team`);
    return "Member removed";
  });
}
