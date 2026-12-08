import type { ActionState } from "@/shared/utilities/action-state";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";

/** Form-level error summary for a server action result. Field errors render next to fields. */
export function FormMessage({ state }: { state: ActionState }) {
  if (state.status !== "error") return null;
  return (
    <Alert variant="destructive" role="alert">
      <AlertDescription>{state.message}</AlertDescription>
    </Alert>
  );
}
