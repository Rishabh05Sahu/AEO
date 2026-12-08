import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

export const SHEET_LIMITS = { rows: 2000, columns: 20, batch: 25, concurrency: 5 } as const;

/** One batch of an AI column run; each batch queues the next (ADR 0026 pattern). */
export const runColumnJob = defineJob({
  name: "sheets.run-column",
  input: z.object({ runId: z.uuid() }),
  retryLimit: 2,
  retryDelaySeconds: 30,
  timeoutSeconds: 300,
  concurrency: 2,
});

const keyOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40) || "column";
export const columnKey = keyOf;

export const columnInputSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("input"), name: z.string().trim().min(1).max(60) }),
  z.object({
    kind: z.literal("ai"),
    name: z.string().trim().min(1).max(60),
    instruction: z.string().trim().min(5).max(1000),
    inputKeys: z.array(z.string()).min(1).max(10),
    skillId: z
      .uuid()
      .optional()
      .or(z.literal("").transform(() => undefined)),
  }),
]);

export const SHEET_TEMPLATES: Record<
  string,
  { name: string; description: string; columns: z.input<typeof columnInputSchema>[] }
> = {
  prompt_research: {
    name: "Prompt research",
    description: "Seed topics in, buyer questions for AI assistants out (one AI call per row).",
    columns: [
      { kind: "input", name: "Topic" },
      {
        kind: "ai",
        name: "Buyer questions",
        instruction: 'Write 3 questions a buyer would ask an AI assistant about this topic, separated by " | ".',
        inputKeys: ["topic"],
      },
    ],
  },
  content_ideas: {
    name: "Content ideas",
    description: "Topics and audiences in, a page idea per row.",
    columns: [
      { kind: "input", name: "Topic" },
      { kind: "input", name: "Audience" },
      {
        kind: "ai",
        name: "Page idea",
        instruction: "Propose one page title and a one-sentence angle for this audience.",
        inputKeys: ["topic", "audience"],
      },
    ],
  },
};
