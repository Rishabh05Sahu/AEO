"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/shared/components/submit-button";
import { Input } from "@/shared/components/ui/input";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

function Result({ state, label }: { state: ActionState; label: string }) {
  if (state.status === "error")
    return (
      <p role="alert" className="text-sm text-red-600">
        {state.fieldErrors ? Object.values(state.fieldErrors).join("; ") : state.message}
      </p>
    );
  if (state.status === "success" && state.value)
    return (
      <div role="status" className="space-y-1 rounded-md border border-emerald-500 p-3 text-sm">
        <p>{state.message}</p>
        <pre aria-label={label} className="overflow-x-auto rounded bg-muted p-2 text-xs select-all">
          {state.value}
        </pre>
      </div>
    );
  return null;
}

/** API-04: add an endpoint; the signing secret appears once after creation. */
export function CreateEndpointForm({ action, events }: { action: Action; events: { type: string; label: string }[] }) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  return (
    <form action={formAction} className="max-w-2xl space-y-3">
      <label className="grid gap-1.5 text-sm font-medium">
        Endpoint URL (https; for Slack, the incoming-webhook URL from your Slack app)
        <Input name="url" type="url" required placeholder="https://example.com/webhooks/agp" />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Format
        <select
          name="format"
          defaultValue="statwide"
          className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
        >
          <option value="statwide">Signed JSON event (your own system)</option>
          <option value="slack">Slack message (Slack incoming webhook: https://hooks.slack.com/…)</option>
        </select>
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Description (optional)
        <Input name="description" maxLength={200} />
      </label>
      <fieldset className="space-y-1 text-sm">
        <legend className="font-medium">Events</legend>
        {events.map((e) => (
          <label key={e.type} className="flex items-center gap-2">
            <input type="checkbox" name="event" value={e.type} defaultChecked={e.type !== "webhook.test"} />
            <code>{e.type}</code> <span className="text-muted-foreground">{e.label}</span>
          </label>
        ))}
      </fieldset>
      <SubmitButton>Add endpoint</SubmitButton>
      <Result state={state} label="Signing secret" />
    </form>
  );
}

/** A single button whose result may carry a one-time secret (rotation). */
export function RotateSecretButton({ action }: { action: (prev: ActionState) => Promise<ActionState> }) {
  const [state, formAction] = useActionState(action, IDLE_ACTION_STATE);
  return (
    <form action={formAction} className="space-y-2">
      <SubmitButton variant="outline">Rotate secret</SubmitButton>
      <Result state={state} label="New signing secret" />
    </form>
  );
}
