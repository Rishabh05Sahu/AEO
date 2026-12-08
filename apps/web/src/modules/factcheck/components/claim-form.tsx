"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { FormField } from "@/shared/components/form-field";
import { FormMessage } from "@/shared/components/form-message";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

const TYPES = ["pricing", "feature", "integration", "certification", "performance", "company", "comparison", "other"];

/** Add a claim the brand stands behind; AI answers are checked against it. */
export function ClaimForm({ action }: { action: Action }) {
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
      <div className="grid gap-4 md:grid-cols-[1fr_3fr]">
        <label className="grid gap-1.5 text-sm font-medium">
          Type
          <select
            name="type"
            defaultValue="pricing"
            className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t[0]!.toUpperCase() + t.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <FormField
          name="text"
          label="Claim"
          placeholder="Acme Pro costs $49 per month, billed annually."
          error={fieldErrors?.text}
          required
        />
      </div>
      <div className="grid gap-4 md:grid-cols-[3fr_1fr]">
        <FormField
          name="sourceUrl"
          label="Source URL (optional)"
          placeholder="https://acme.com/pricing"
          error={fieldErrors?.sourceUrl}
        />
        <FormField name="verifiedAt" label="Verified on (optional)" type="date" error={fieldErrors?.verifiedAt} />
      </div>
      <SubmitButton className="justify-self-start">Add claim</SubmitButton>
    </form>
  );
}
