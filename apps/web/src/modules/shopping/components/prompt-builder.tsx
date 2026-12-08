import { createShoppingPromptsAction } from "@/modules/shopping/actions";
import { ActionForm } from "@/shared/components/action-form";
import { Input } from "@/shared/components/ui/input";

const TEMPLATES = [
  ["buy", "Where can I buy the <product> from <brand>, and how much does it cost?"],
  ["reviews", "Is the <product> by <brand> worth it? What do reviews say?"],
  ["alternatives", "What are the best alternatives to the <product>?"],
] as const;

/** SHP-02: turns chosen products into tracked buyer questions (shown verbatim; no model involved). */
export function PromptBuilder(props: { orgSlug: string; brandId: string; products: { id: string; title: string }[] }) {
  return (
    <ActionForm
      action={createShoppingPromptsAction.bind(null, props.orgSlug, props.brandId)}
      submitLabel="Add shopping prompts"
      resetOnSuccess
    >
      <fieldset className="space-y-1 text-sm">
        <legend className="font-medium">Products (up to 10)</legend>
        <div className="grid max-h-48 gap-1 overflow-y-auto rounded-md border p-2 md:grid-cols-2">
          {props.products.map((p) => (
            <label key={p.id} className="flex items-center gap-2">
              <input type="checkbox" name="productId" value={p.id} />
              {p.title}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-1 text-sm">
        <legend className="font-medium">Questions</legend>
        {TEMPLATES.map(([value, text], i) => (
          <label key={value} className="flex items-center gap-2">
            <input type="checkbox" name="template" value={value} defaultChecked={i === 0} />
            {text}
          </label>
        ))}
      </fieldset>
      <label className="grid max-w-32 gap-1.5 text-sm font-medium">
        Country
        <Input name="country" defaultValue="US" maxLength={2} />
      </label>
    </ActionForm>
  );
}
