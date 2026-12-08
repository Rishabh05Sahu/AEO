"use client";

import { useActionState, useEffect, type ComponentProps } from "react";
import { toast } from "sonner";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

interface ActionButtonProps extends Omit<ComponentProps<typeof SubmitButton>, "action"> {
  action: (prev: ActionState) => Promise<ActionState>;
}

/** A single button bound to a server action, reporting the result as a toast. */
export function ActionButton({ action, children, ...buttonProps }: ActionButtonProps) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  useEffect(() => {
    if (state.status === "error") toast.error(state.message);
    if (state.status === "success") toast.success(state.message);
  }, [state]);

  return (
    <form action={formAction}>
      <SubmitButton {...buttonProps}>{children}</SubmitButton>
    </form>
  );
}
