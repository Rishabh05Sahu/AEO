"use client";

import { useActionState, useEffect, useState, type ComponentProps } from "react";
import { toast } from "sonner";
import { SubmitButton } from "@/shared/components/submit-button";
import { Button } from "@/shared/components/ui/button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

interface ConfirmActionButtonProps {
  label: string;
  confirmLabel: string;
  question: string;
  action: (prev: ActionState) => Promise<ActionState>;
  size?: ComponentProps<typeof Button>["size"];
}

/** Two-step inline confirmation for destructive actions; avoids browser confirm() dialogs. */
export function ConfirmActionButton({
  label,
  confirmLabel,
  question,
  action,
  size = "default",
}: ConfirmActionButtonProps) {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);

  useEffect(() => {
    if (state.status === "error") toast.error(state.message);
    if (state.status === "success") toast.success(state.message);
  }, [state]);

  if (!confirming) {
    return (
      <Button variant="outline" size={size} onClick={() => setConfirming(true)}>
        {label}
      </Button>
    );
  }

  return (
    <form action={formAction} className="flex flex-wrap items-center justify-end gap-2">
      <span className="text-sm">{question}</span>
      <SubmitButton variant="destructive" size={size}>
        {confirmLabel}
      </SubmitButton>
      <Button type="button" variant="ghost" size={size} onClick={() => setConfirming(false)}>
        Cancel
      </Button>
    </form>
  );
}
