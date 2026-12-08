"use server";

import { createApiKey, revokeApiKey } from "@acknowleg/domain/api-keys";
import { revalidatePath } from "next/cache";
import { runAction } from "@/server/action-state";
import { requireTenant } from "@/server/tenant";
import type { ActionState } from "@/shared/utilities/action-state";

const keysPath = (orgSlug: string) => `/o/${orgSlug}/settings/api-keys`;

/** Creates a key; the full key is returned once in `value` and never stored. */
export async function createApiKeyAction(orgSlug: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await requireTenant(orgSlug);
  let key = "";
  const state = await runAction("api_keys.create", async () => {
    const created = await createApiKey(ctx, {
      name: form.get("name"),
      scopes: form.getAll("scope").filter((v) => typeof v === "string"),
      expiresInDays: form.get("expiresInDays") || undefined,
    });
    key = created.key;
    revalidatePath(keysPath(orgSlug));
    return "Key created. Copy it now: it will not be shown again.";
  });
  return state.status === "success" ? { ...state, value: key } : state;
}

export async function revokeApiKeyAction(orgSlug: string, keyId: string, _prev: ActionState) {
  const ctx = await requireTenant(orgSlug);
  return runAction("api_keys.revoke", async () => {
    await revokeApiKey(ctx, keyId);
    revalidatePath(keysPath(orgSlug));
    return "Key revoked";
  });
}
