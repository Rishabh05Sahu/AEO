import type { ContentRequest } from "@acknowleg/answer-engines";
import { withTenant } from "@acknowleg/db";
import type { PackItem } from "../competitors/battlecards/evidence-pack";
import { buildContentEvidence } from "./evidence";
import { briefQuestions, parseBrief } from "./versions";

/** Everything the writer receives for one document, loaded in one tenant transaction. */
export async function evidenceForDraft(
  organizationId: string,
  documentId: string,
): Promise<{ request: ContentRequest; evidence: PackItem[]; brandDomain: string } | null> {
  return withTenant(organizationId, async (tx) => {
    const document = await tx.contentDocument.findFirst({
      where: { id: documentId, organizationId },
      include: {
        brand: { select: { id: true, name: true, domain: true } },
        competitor: { select: { id: true, name: true } },
      },
    });
    if (!document) return null;
    const brief = parseBrief(document.brief);
    const evidence = await buildContentEvidence(tx, {
      organizationId,
      brandId: document.brandId,
      brandName: document.brand.name,
      competitor: document.type === "comparison" ? document.competitor : null,
    });
    return {
      evidence,
      brandDomain: document.brand.domain,
      request: {
        brandName: document.brand.name,
        contentType: document.type,
        title: document.title,
        audience: brief.audience,
        targetQuestions: await briefQuestions(tx, document.brandId, brief),
        outline: brief.outline,
        evidence: evidence.map(({ id, text }) => ({ id, text })),
      },
    };
  });
}
