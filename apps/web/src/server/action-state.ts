import "server-only";
import { createLogger, isAppError } from "@acknowleg/core";
import { unstable_rethrow } from "next/navigation";
import type { ActionState } from "@/shared/utilities/action-state";

const log = createLogger("server-action");

/** Runs a server action body and converts failures into a serializable form state. */
export async function runAction(name: string, body: () => Promise<string>): Promise<ActionState> {
  try {
    return { status: "success", message: await body() };
  } catch (error) {
    // Let Next.js redirects and notFound() propagate.
    unstable_rethrow(error);
    if (isAppError(error)) {
      if (error.code === "INTERNAL") log.error({ err: error, action: name }, "action failed");
      return { status: "error", message: error.message, ...fieldErrorsOf(error.details) };
    }
    log.error({ err: error, action: name }, "unexpected action failure");
    return { status: "error", message: "Something went wrong. Please try again." };
  }
}

function fieldErrorsOf(details: unknown): { fieldErrors?: Record<string, string> } {
  if (typeof details !== "object" || details === null || !("fieldErrors" in details)) return {};
  const { fieldErrors } = details;
  if (typeof fieldErrors !== "object" || fieldErrors === null) return {};
  return { fieldErrors: Object.fromEntries(Object.entries(fieldErrors).map(([k, v]) => [k, String(v)])) };
}
