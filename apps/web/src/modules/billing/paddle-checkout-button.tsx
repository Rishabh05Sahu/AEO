"use client";

import { useActionState, useEffect } from "react";
import { SubmitButton } from "@/shared/components/submit-button";
import { IDLE_ACTION_STATE, type ActionState } from "@/shared/utilities/action-state";

interface PaddleGlobal {
  Environment: { set: (env: "sandbox") => void };
  Initialize: (options: { token: string; eventCallback: (event: { name?: string }) => void }) => void;
  Checkout: { open: (options: { transactionId: string; settings?: { displayMode?: "overlay" } }) => void };
}
declare global {
  interface Window {
    Paddle?: PaddleGlobal;
    agpPaddleReady?: boolean;
  }
}

const SCRIPT = "https://cdn.paddle.com/paddle/v2/paddle.js";

/** Loads Paddle.js once and initializes it (Paddle.Initialize may be called only once per page). */
function loadPaddle(token: string, sandbox: boolean, onCompleted: () => void): Promise<PaddleGlobal> {
  return new Promise((resolve, reject) => {
    const ready = () => {
      const paddle = window.Paddle!;
      if (!window.agpPaddleReady) {
        if (sandbox) paddle.Environment.set("sandbox");
        paddle.Initialize({ token, eventCallback: (event) => event.name === "checkout.completed" && onCompleted() });
        window.agpPaddleReady = true;
      }
      resolve(paddle);
    };
    if (window.Paddle) return ready();
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = ready;
    script.onerror = () => reject(new Error("Could not load Paddle checkout"));
    document.head.appendChild(script);
  });
}

/**
 * BIL-04: asks the server for a Paddle transaction (organization set server-side), then opens
 * Paddle's checkout overlay for it. Payment details are entered only in Paddle's checkout; on
 * completion the page reloads with ?checkout=success, which syncs the plan from Paddle.
 */
export function PaddleCheckoutButton(props: {
  action: (prev: ActionState) => Promise<ActionState>;
  label: string;
  clientToken: string;
  sandbox: boolean;
}) {
  const [state, formAction] = useActionState(props.action, IDLE_ACTION_STATE);
  useEffect(() => {
    if (state.status !== "success" || !state.value) return;
    const transactionId = state.value;
    const done = () => window.location.assign(`${window.location.pathname}?checkout=success`);
    loadPaddle(props.clientToken, props.sandbox, done)
      .then((paddle) => paddle.Checkout.open({ transactionId, settings: { displayMode: "overlay" } }))
      .catch(() => undefined);
  }, [state, props.clientToken, props.sandbox]);
  return (
    <form action={formAction} className="space-y-1">
      <SubmitButton>{props.label}</SubmitButton>
      {state.status === "error" ? (
        <p role="alert" className="text-xs text-red-600">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
