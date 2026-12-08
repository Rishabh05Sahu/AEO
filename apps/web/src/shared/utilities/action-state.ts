/** Serializable result of a form server action, consumed by useActionState. */
export type ActionState =
  | { status: "idle" }
  | { status: "success"; message: string; value?: string }
  | { status: "error"; message: string; fieldErrors?: Record<string, string> };

export const IDLE_ACTION_STATE: ActionState = { status: "idle" };
