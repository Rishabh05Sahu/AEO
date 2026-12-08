import type { Tx } from "@acknowleg/db";
import { buildEvidencePack, type PackItem } from "../competitors/battlecards/evidence-pack";

/** Claims sent to the writer, at most; the registry allows 50 active claims. */
const MAX_CLAIMS = 50;

/**
 * What a draft may state: the brand's active claims (C1…, written and verified by the brand) and,
 * for a comparison, the competitor evidence pack used for battlecards (E1…: measured visibility,
 * verified plans, features and changes). Every item is code-built text with a source link.
 */
export async function buildContentEvidence(
  tx: Tx,
  context: {
    organizationId: string;
    brandId: string;
    brandName: string;
    competitor: { id: string; name: string } | null;
  },
): Promise<PackItem[]> {
  const claims = await tx.brandClaim.findMany({
    where: { brandId: context.brandId, isActive: true },
    orderBy: { createdAt: "asc" },
    take: MAX_CLAIMS,
    select: { text: true, sourceUrl: true },
  });
  const items: PackItem[] = claims.map((claim, index) => ({
    id: `C${index + 1}`,
    text: `${context.brandName} states: ${claim.text}`,
    link: claim.sourceUrl,
  }));
  if (context.competitor) {
    items.push(...(await buildEvidencePack(tx, { ...context, competitor: context.competitor })));
  }
  return items;
}
