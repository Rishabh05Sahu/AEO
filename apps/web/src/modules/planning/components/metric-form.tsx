"use client";

import { useState } from "react";
import { ActionForm } from "@/shared/components/action-form";
import { Input } from "@/shared/components/ui/input";
import type { ActionState } from "@/shared/utilities/action-state";

interface MetricFormProps {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  prompts: { id: string; text: string }[];
  competitors: { id: string; name: string }[];
}

const selectClass = "h-9 rounded-md border border-input bg-transparent px-2 text-sm font-normal";

/** AGT-19/24: start tracking a metric; its baseline is measured immediately. */
export function MetricForm({ action, prompts, competitors }: MetricFormProps) {
  const [kind, setKind] = useState("brand_mention_rate");
  return (
    <ActionForm action={action} submitLabel="Track metric">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium">
          Metric
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className={selectClass}>
            <option value="brand_mention_rate">Brand mention rate</option>
            <option value="prompt_mention_rate">Mention rate for one prompt</option>
            <option value="competitor_mention_rate">Competitor mention rate</option>
            <option value="domain_citation_rate">Answers citing a domain</option>
          </select>
        </label>
        {kind === "prompt_mention_rate" ? (
          <label className="grid gap-1.5 text-sm font-medium">
            Prompt
            <select name="promptId" className={selectClass}>
              {prompts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.text}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {kind === "competitor_mention_rate" ? (
          <label className="grid gap-1.5 text-sm font-medium">
            Competitor
            <select name="competitorId" className={selectClass}>
              {competitors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {kind === "domain_citation_rate" ? (
          <label className="grid gap-1.5 text-sm font-medium">
            Domain
            <Input name="domain" placeholder="acme.com" required />
          </label>
        ) : null}
      </div>
    </ActionForm>
  );
}
