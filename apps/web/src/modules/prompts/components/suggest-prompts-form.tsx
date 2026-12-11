"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { FormField } from "@/shared/components/form-field";
import { FormMessage } from "@/shared/components/form-message";
import { LanguageSelect } from "@/shared/components/language-select";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

interface SuggestPromptsFormProps {
  action: Action;
  defaultCategory: string;
  disabled: boolean;
}

export function SuggestPromptsForm({ action, defaultCategory, disabled }: SuggestPromptsFormProps) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  useEffect(() => {
    if (state.status === "success") toast.success(state.message);
  }, [state]);

  return (
    <form action={formAction} className="grid gap-4">
      <FormMessage state={state} />
      <div className="grid gap-4 md:grid-cols-[1fr_8rem_12rem]">
        <FormField
          name="category"
          label="What do you sell?"
          defaultValue={defaultCategory}
          placeholder="Product analytics for B2B SaaS companies"
          hint="In your customers' words. Used only to generate questions."
          maxLength={300}
          error={fieldErrors?.category}
          required
        />
        <FormField name="country" label="Market" defaultValue="US" maxLength={2} error={fieldErrors?.country} />
        <LanguageSelect label="Question language" error={fieldErrors?.language} />
      </div>
      <SubmitButton className="justify-self-start" variant="outline" disabled={disabled}>
        Suggest prompts
      </SubmitButton>
    </form>
  );
}
