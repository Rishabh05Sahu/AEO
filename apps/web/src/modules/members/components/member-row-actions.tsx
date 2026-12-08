"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

const ROLES = ["owner", "admin", "member", "viewer"] as const;

interface MemberRowActionsProps {
  role: (typeof ROLES)[number];
  changeRole: (prev: ActionState, form: FormData) => Promise<ActionState>;
  remove: (prev: ActionState) => Promise<ActionState>;
}

function useToastResult(state: ActionState) {
  useEffect(() => {
    if (state.status === "success") toast.success(state.message);
    if (state.status === "error") toast.error(state.message);
  }, [state]);
}

/** Role change and removal controls. Server-side rules decide what is actually allowed. */
export function MemberRowActions({ role, changeRole, remove }: MemberRowActionsProps) {
  const [roleState, roleAction] = useActionState(changeRole, IDLE_ACTION_STATE);
  const [removeState, removeAction] = useActionState(remove, IDLE_ACTION_STATE);
  useToastResult(roleState);
  useToastResult(removeState);

  return (
    <div className="flex items-center justify-end gap-2">
      <form action={roleAction} className="flex items-center gap-2">
        <select
          name="role"
          defaultValue={role}
          className="h-8 rounded-md border border-input bg-transparent px-2 text-sm"
          aria-label="Role"
        >
          {ROLES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <SubmitButton size="sm" variant="outline">
          Update
        </SubmitButton>
      </form>
      <form action={removeAction}>
        <SubmitButton size="sm" variant="ghost" className="text-destructive">
          Remove
        </SubmitButton>
      </form>
    </div>
  );
}
