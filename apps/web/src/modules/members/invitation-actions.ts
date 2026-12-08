"use server";

import { createLogger } from "@acknowleg/core";
import { invitationEmail, sendEmail } from "@acknowleg/domain/email";
import { acceptInvitation, createInvitation, revokeInvitation } from "@acknowleg/domain/invitations";
import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAction } from "@/server/action-state";
import { requireUser } from "@/server/session";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const log = createLogger("invitations");

/** Links use the configured public origin, never request headers (no Host-header injection). */
function inviteUrl(token: string): string {
  const origin = process.env.APP_URL;
  if (!origin) throw new Error("APP_URL is not configured");
  return new URL(`/invite/${token}`, origin).toString();
}

export async function createInvitationAction(
  orgSlug: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  const inviter = await requireUser();
  let url = "";
  const state = await runAction("invitation.create", async () => {
    const { invitation, token } = await createInvitation(ctx, { email: form.get("email"), role: form.get("role") });
    url = inviteUrl(token);
    revalidatePath(`/o/${orgSlug}/settings/team`);
    // Best effort: the invitation exists either way, and the link below still works.
    const emailed = await sendEmail(
      invitationEmail(invitation.email, {
        organizationName: ctx.organizationName,
        inviterName: inviter.name,
        role: invitation.role,
        url,
      }),
    )
      .then((result) => result.delivered)
      .catch((error: unknown) => {
        log.error({ err: error }, "invitation email failed");
        return false;
      });
    return emailed
      ? `Invitation emailed to ${invitation.email}. You can also share this link; it is shown only once.`
      : "Invitation created. Email is not set up, so share this link with the invitee; it is shown only once.";
  });
  return state.status === "success" ? { ...state, value: url } : state;
}

export async function revokeInvitationAction(
  orgSlug: string,
  invitationId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  return runAction("invitation.revoke", async () => {
    await revokeInvitation(ctx, invitationId);
    revalidatePath(`/o/${orgSlug}/settings/team`);
    return "Invitation revoked";
  });
}

export async function acceptInvitationAction(token: string, _prev: ActionState): Promise<ActionState> {
  const user = await requireUser();
  let slug = "";
  const state = await runAction("invitation.accept", async () => {
    slug = (await acceptInvitation(user, token)).organizationSlug;
    return "Invitation accepted";
  });
  if (state.status === "success") redirect(`/o/${slug}` as Route);
  return state;
}
