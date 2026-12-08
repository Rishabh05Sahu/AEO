"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { FormField } from "@/shared/components/form-field";
import { FormMessage } from "@/shared/components/form-message";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

interface WatchPageFormProps {
  action: Action;
  competitors: { id: string; name: string; domain: string }[];
  kinds: { value: string; label: string }[];
}

const selectClass = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

/** Add a competitor URL to re-read daily. Only competitors with a domain can be chosen. */
export function WatchPageForm({ action, competitors, kinds }: WatchPageFormProps) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  const formRef = useRef<HTMLFormElement>(null);
  const fieldErrors = state.status === "error" ? state.fieldErrors : undefined;

  useEffect(() => {
    if (state.status !== "success") return;
    toast.success(state.message);
    formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="grid gap-4">
      <FormMessage state={state} />
      <div className="grid gap-4 md:grid-cols-[1fr_2fr_1fr]">
        <label className="grid gap-1.5 text-sm font-medium">
          Competitor
          <select name="competitorId" className={selectClass} required>
            {competitors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.domain})
              </option>
            ))}
          </select>
        </label>
        <FormField
          name="url"
          label="Page URL"
          placeholder="https://rival.com/pricing"
          error={fieldErrors?.url}
          required
        />
        <label className="grid gap-1.5 text-sm font-medium">
          Page type
          <select name="kind" className={selectClass} defaultValue="pricing">
            {kinds.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <SubmitButton className="justify-self-start">Watch page</SubmitButton>
    </form>
  );
}
