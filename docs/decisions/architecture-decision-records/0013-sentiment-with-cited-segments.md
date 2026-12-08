# ADR 0013 — Sentiment is model-estimated and cites numbered answer segments

**Status:** Accepted · 2026-12-01

## Context
Sentiment (VIS-006) needs a language model: rules cannot judge tone. The PRD requires every result to be labelled model-estimated and to cite the part of the answer it is based on. The risk is evidence the model invents or distorts, shown as if it came from the answer.

Three approaches were tried against real Gemini answers (`gemini-2.5-flash`, temperature 0):

1. **Ask for an exact quote, then check it is a substring of the answer.** On prose answers this mostly worked. On a list-style answer (Markdown headings with bullets), every quote failed the check. The model first returned the bare company name. Asked for full sentences instead, it prefixed labels ("Mixpanel: …"). Told not to add words, it rewrote bullets into sentences ("Mixpanel is often praised for…" where the answer said "Often praised for…"). The checks stopped any false evidence from being stored, but the feature produced nothing on a common answer format.
2. **Accept quotes that pass a substring check alone.** This was rejected. A bare name ("Mixpanel") and an unrelated introduction both pass that check, yet neither is evidence about the company.
3. **Number the answer's segments and have the model cite segment numbers.** The evidence text is then always the stored answer's own text.

## Decision
- The answer is split into numbered segments by a deterministic function, `segmentAnswer`: first by line, then by sentence. Markdown emphasis is removed, and a full stop after a digit, as in "### 1. Acme", does not end a sentence. The instruction shows these segments. The model returns, per company, a label (positive / neutral / negative / mixed), 1–3 segment numbers and up to 5 descriptor phrases.
- The verifier re-runs `segmentAnswer` on the stored answer. It keeps a result only if all of these hold:
  - every cited number exists;
  - the cited text has at least 5 words;
  - the text is about the company: it names the company or an alias, or the nearest tracked company named before it is this one (a bullet in that company's section).
- Descriptors are kept only if they have 2 or more words and appear in the answer (case-insensitive, Markdown emphasis ignored). Anything else is dropped and counted.
- Results are stored in `answer_sentiments` with the engine, model and classifier version (`sentiment-v2`). The UI labels them model-estimated and shows the cited text.
- Analysis runs in the monitoring job after the answer is saved, and is best-effort: a failure, a missing model or an exhausted budget never fails the run. A backfill job (`visibility.analyze-sentiment`, 25 answers per run) covers earlier or failed answers. Each analysis counts as one call against the monthly answer-engine budget, and its raw response is stored and reused on retry.

## Consequences
- Evidence can no longer be invented: the worst case is a weak but real passage. Live check: 8 of 8 companies kept across a prose answer and a list answer, about 2.2 s and 2,100 tokens per answer.
- The label itself is still a model judgement. The PRD's ≥ 90 % agreement evaluation set is not built yet, so the UI says "model-estimated" and shows the evidence next to every label.
- Changing the segmenter changes segment numbers. Stored raw responses are only reused for the same answer, and the classifier version must be bumped if the segmentation rules change.
- Sentiment roughly doubles the calls per monitoring run when answers mention tracked companies. Both count against the same monthly budget.
