"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { FormMessage } from "@/shared/components/form-message";
import { SubmitButton } from "@/shared/components/submit-button";
import { cn } from "@/shared/utilities/cn";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

interface ActionFormProps {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  submitLabel: string;
  children: ReactNode;
  className?: string;
  /** Clears the fields after success (e.g. secrets, comments). */
  resetOnSuccess?: boolean;
  /** Extra submit buttons rendered next to the main one (e.g. name="decision" value="…"). */
  extraButtons?: ReactNode;
  /** Name/value sent by the main button, when several buttons submit different values. */
  submitName?: string;
  submitValue?: string;
}

/** A form bound to a server action: errors inline, success as a toast. */
export function ActionForm({
  action,
  submitLabel,
  children,
  className,
  resetOnSuccess,
  extraButtons,
  submitName,
  submitValue,
}: ActionFormProps) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status !== "success") return;
    toast.success(state.message);
    if (resetOnSuccess) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form ref={formRef} action={formAction} className={cn("grid gap-3", className)}>
      <FormMessage state={state} />
      {children}
      <div className="flex flex-wrap gap-2">
        <SubmitButton name={submitName} value={submitValue}>
          {submitLabel}
        </SubmitButton>
        {extraButtons}
      </div>
    </form>
  );
}
