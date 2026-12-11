"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { FormField } from "@/shared/components/form-field";
import { FormMessage } from "@/shared/components/form-message";
import { LanguageSelect } from "@/shared/components/language-select";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

export function PromptForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  useEffect(() => {
    if (state.status !== "success") return;
    toast.success(state.message);
    formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="grid gap-4 rounded-lg border p-4">
      <FormMessage state={state} />
      <div className="grid gap-4 md:grid-cols-[1fr_8rem_12rem]">
        <FormField
          name="text"
          label="Prompt"
          placeholder="What are the best product analytics tools for B2B SaaS startups?"
          hint="Write it the way a potential customer would ask an AI assistant, in their language."
          error={fieldErrors?.text}
          required
        />
        <FormField name="country" label="Country" defaultValue="US" maxLength={2} error={fieldErrors?.country} />
        <LanguageSelect error={fieldErrors?.language} />
      </div>
      <SubmitButton className="justify-self-start">Add prompt</SubmitButton>
    </form>
  );
}
