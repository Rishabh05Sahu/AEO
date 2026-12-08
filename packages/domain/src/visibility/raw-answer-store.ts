import type { RawAnswer } from "@acknowleg/answer-engines";
import { getStorage, tenantKey } from "@acknowleg/storage";
import { z } from "zod";

const envelopeSchema = z.object({
  engine: z.string(),
  model: z.string(),
  collectionMethod: z.enum([
    "api_model",
    "api_search_grounded",
    "licensed_panel",
    "customer_supplied",
    "browser_capture",
    "fixture",
  ]),
  providerResponseId: z.string().nullable(),
  collectedAt: z.iso.datetime(),
  payload: z.string(),
});

export function rawAnswerKey(organizationId: string, promptRunId: string): string {
  return tenantKey(organizationId, "answers", `${promptRunId}.json`);
}

/** Stores the untouched provider response with its provenance. */
export async function saveRawAnswer(key: string, raw: RawAnswer): Promise<void> {
  const envelope = { ...raw, collectedAt: raw.collectedAt.toISOString() };
  await getStorage().put(key, JSON.stringify(envelope), "application/json");
}

/**
 * Loads a previously stored answer. A retry after a later failure reuses it instead of paying
 * the provider again for the same run.
 */
export async function loadRawAnswer(key: string): Promise<RawAnswer | null> {
  const bytes = await getStorage().get(key);
  if (!bytes) return null;
  const parsed = envelopeSchema.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
  if (!parsed.success) return null;
  return { ...parsed.data, collectedAt: new Date(parsed.data.collectedAt) };
}
