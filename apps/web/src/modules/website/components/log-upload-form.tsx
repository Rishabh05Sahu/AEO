"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import { toast } from "sonner";
import { FormMessage } from "@/shared/components/form-message";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/** Upload one Apache/nginx access log (plain or .gz, up to 10 MB). */
export function LogUploadForm({ action }: { action: Action }) {
  const id = useId();
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status !== "success") return;
    toast.success(state.message);
    formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="grid gap-3 rounded-lg border p-4">
      <FormMessage state={state} />
      <label htmlFor={id} className="text-sm font-medium">
        Access log file
      </label>
      <input
        id={id}
        name="file"
        type="file"
        accept=".log,.txt,.gz,text/plain,application/gzip"
        required
        className="text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-transparent file:px-3 file:py-1.5"
      />
      <p className="text-xs text-muted-foreground">
        Apache or nginx &quot;combined&quot; format, plain or .gz, up to 10 MB. IP addresses are used only to verify
        crawlers and the file is deleted after processing; only counts are kept.
      </p>
      <SubmitButton className="justify-self-start">Upload log</SubmitButton>
    </form>
  );
}
