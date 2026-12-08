import type { Tx } from "@acknowleg/db";
import { collectAnswerEvidence } from "./evidence-answers";
import { collectPageEvidence } from "./evidence-pages";

export interface PackItem {
  id: string;
  /** Written by code from stored data; never by a model. */
  text: string;
  /** Path relative to the organization, e.g. "brands/<id>/answers/<id>", or an external URL. */
  link: string | null;
}

export interface PackContext {
  organizationId: string;
  brandId: string;
  brandName: string;
  competitor: { id: string; name: string };
}

/**
 * The evidence a battlecard may use: AI visibility, how answers describe the competitor, its
 * plans, features, integrations and recent changes. Every item is a fact sentence built from
 * measured or verified data with a link to its source.
 */
export async function buildEvidencePack(tx: Tx, context: PackContext): Promise<PackItem[]> {
  const facts = [...(await collectAnswerEvidence(tx, context)), ...(await collectPageEvidence(tx, context))];
  return facts.map((fact, index) => ({ id: `E${index + 1}`, ...fact }));
}
