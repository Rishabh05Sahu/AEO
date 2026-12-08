import type { RawAnswer } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import { ANSWER_ENGINE_CALL, recordUsage, remainingAnswerEngineCalls } from "../usage";
import { loadRawAnswer, saveRawAnswer } from "../visibility/raw-answer-store";

interface ModelCall {
  organizationId: string;
  jobRunId: string;
  /** Tenant storage key for the raw response; a retry reuses it instead of paying again. */
  storageKey: string;
  call: () => Promise<RawAnswer>;
  usage: (raw: RawAnswer) => { inputTokens: number | null; outputTokens: number | null };
}

/**
 * One metered model call per stored key: returns the stored response when present, otherwise
 * checks the monthly budget (null when exhausted), calls the model, stores the untouched response
 * and records usage.
 */
export async function meteredModelCall({ organizationId, jobRunId, storageKey, call, usage }: ModelCall) {
  const stored = await loadRawAnswer(storageKey);
  if (stored) return stored;
  const remaining = await withTenant(organizationId, (tx) => remainingAnswerEngineCalls(tx, organizationId));
  if (remaining <= 0) return null;
  const raw = await call();
  await saveRawAnswer(storageKey, raw);
  const tokens = usage(raw);
  await withTenant(organizationId, (tx) =>
    recordUsage(tx, organizationId, {
      meter: ANSWER_ENGINE_CALL,
      provider: raw.engine,
      model: raw.model,
      inputTokens: tokens.inputTokens,
      outputTokens: tokens.outputTokens,
      jobRunId,
    }),
  );
  return raw;
}
