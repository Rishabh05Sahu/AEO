import type { AnswerDiff } from "./change-detection";
import { describeChange } from "./describe-change";

/** Visibility alerts (VIS-022): only changes a team would act on. Neutral churn stays in the feed. */
export function isAlertWorthy(diff: AnswerDiff): boolean {
  if (diff.kind === "brand_lost" || diff.kind === "brand_gained") return true;
  const { brandPositionBefore: before, brandPositionAfter: after } = diff;
  return diff.kind === "position_changed" && before !== null && after !== null && after > before;
}

export interface AlertContext {
  brandName: string;
  promptText: string;
  engine: string;
}

/** Notification text for an alert-worthy change, written for someone who was not watching. */
export function alertMessage(diff: AnswerDiff, context: AlertContext): { title: string; body: string } {
  const description = describeChange(diff, context.brandName);
  const detail = description.details.length ? ` ${description.details.join(". ")}.` : "";
  return {
    title: description.headline,
    body: `${context.engine} · "${context.promptText}".${detail}`,
  };
}
