/** Shown when a reply fails verification or no model/budget is available. */
export const FALLBACK_REPLY =
  "I don't have verified information on that. Leave your email and the team will get back to you.";
const MAX_REPLY = 800;

const numbersIn = (text: string) => text.match(/\d+(?:[.,]\d+)*/g) ?? [];
const normalize = (n: string) => n.replace(/,/g, "");

/**
 * LEAD-05 code check on a model reply, independent of the model's own rules:
 * - links and markdown are stripped (the reply is plain text);
 * - cites keep only real evidence ids;
 * - any number must appear in the evidence it could come from (all evidence, since a short reply
 *   may state a fact without citing it); otherwise the whole reply is replaced by the fallback.
 */
export function verifyReply(
  model: { reply: string; cites: string[]; offerContact: boolean },
  evidence: { id: string; text: string }[],
): { reply: string; cites: string[]; offerContact: boolean; replaced: boolean } {
  const ids = new Set(evidence.map((e) => e.id));
  const cites = [...new Set(model.cites)].filter((id) => ids.has(id));
  const reply = model.reply
    .replace(/\bhttps?:\/\/\S+/gi, "")
    .replace(/\bwww\.\S+/gi, "")
    .replace(/[*_`#>[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_REPLY);
  const known = new Set(evidence.flatMap((e) => numbersIn(e.text).map(normalize)));
  const unsupported = numbersIn(reply).some((n) => !known.has(normalize(n)));
  if (!reply || unsupported) return { reply: FALLBACK_REPLY, cites: [], offerContact: true, replaced: true };
  return { reply, cites, offerContact: model.offerContact, replaced: false };
}
