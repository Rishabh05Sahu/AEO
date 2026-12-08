import { createDocumentAction } from "@/modules/content/actions";
import { ActionForm } from "@/shared/components/action-form";
import { Input } from "@/shared/components/ui/input";

const TYPES = [
  { value: "article", label: "Article" },
  { value: "faq", label: "FAQ page" },
  { value: "comparison", label: "Comparison page" },
  { value: "landing", label: "Landing page" },
];

interface BriefFormProps {
  orgSlug: string;
  brandId: string;
  prompts: { id: string; text: string }[];
  competitors: { id: string; name: string }[];
}

const fieldClass = "grid gap-1.5 text-sm font-medium";
const boxClass = "rounded-md border border-input bg-transparent px-2 py-1.5 text-sm font-normal";

/** CNT-07: a brief. The draft is written from it and from the brand's claims. */
export function BriefForm({ orgSlug, brandId, prompts, competitors }: BriefFormProps) {
  return (
    <ActionForm action={createDocumentAction.bind(null, orgSlug, brandId)} submitLabel="Create brief">
      <div className="grid gap-3 md:grid-cols-[1fr_2fr]">
        <label className={fieldClass}>
          Type
          <select name="type" defaultValue="article" className={`h-9 ${boxClass}`}>
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className={fieldClass}>
          Title
          <Input name="title" required minLength={3} maxLength={200} placeholder="How much does Acme cost?" />
        </label>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className={fieldClass}>
          Audience (optional)
          <Input name="audience" maxLength={200} placeholder="Founders of B2B SaaS startups" />
        </label>
        <label className={fieldClass}>
          Competitor (comparison pages)
          <select name="competitorId" defaultValue="" className={`h-9 ${boxClass}`}>
            <option value="">None</option>
            {competitors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {prompts.length ? (
        <fieldset className="grid gap-1.5 text-sm">
          <legend className="pb-1 font-medium">Target prompts (up to 20)</legend>
          <div className="grid max-h-40 gap-1 overflow-y-auto rounded-md border p-2">
            {prompts.map((p) => (
              <label key={p.id} className="flex items-start gap-2">
                <input type="checkbox" name="promptIds" value={p.id} className="mt-1" />
                <span>{p.text}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        <label className={fieldClass}>
          Other questions to answer (one per line)
          <textarea name="questions" rows={3} className={boxClass} />
        </label>
        <label className={fieldClass}>
          Outline: section headings (one per line, optional)
          <textarea name="outline" rows={3} className={boxClass} />
        </label>
      </div>
    </ActionForm>
  );
}
