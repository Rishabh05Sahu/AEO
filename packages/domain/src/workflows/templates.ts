import type { WorkflowDefinition } from "./definition";

/** Starting points; each validates like any user definition. */
export const WORKFLOW_TEMPLATES: Record<string, { name: string; description: string; definition: WorkflowDefinition }> =
  {
    weekly_opportunity_review: {
      name: "Weekly opportunity review",
      description:
        "Find opportunities, summarize the top ones with the analyst model, ask an approver, then create a project and notify the team. Nothing is created without approval.",
      definition: {
        version: 1,
        limits: { maxSteps: 15, maxModelCalls: 2, maxMinutes: 15 },
        start: "detect",
        nodes: [
          { id: "detect", type: "detect_opportunities", next: "opportunities" },
          { id: "opportunities", type: "tool", tool: "open_opportunities", args: {}, next: "visibility" },
          { id: "visibility", type: "tool", tool: "visibility_overview", args: {}, next: "any_open" },
          {
            id: "any_open",
            type: "condition",
            source: "opportunities",
            op: ">",
            value: 0,
            then: "summary",
            else: null,
          },
          {
            id: "summary",
            type: "ai_summary",
            instruction: "Summarize the most important opportunities this week and propose up to 3 next steps.",
            next: "approve",
          },
          { id: "approve", type: "approval", title: "Create this week's project?", next: "project" },
          { id: "project", type: "create_project", name: "Weekly opportunities", next: "tell_team" },
          { id: "tell_team", type: "notify", title: "This week's opportunity project is ready", next: null },
        ],
      },
    },
    visibility_digest: {
      name: "Visibility digest",
      description: "Summarize AI visibility and recent answer changes for the team, in the app.",
      definition: {
        version: 1,
        limits: { maxSteps: 10, maxModelCalls: 1, maxMinutes: 10 },
        start: "visibility",
        nodes: [
          { id: "visibility", type: "tool", tool: "visibility_overview", args: {}, next: "changes" },
          { id: "changes", type: "tool", tool: "recent_answer_changes", args: {}, next: "summary" },
          {
            id: "summary",
            type: "ai_summary",
            instruction: "Summarize how our AI visibility changed and why.",
            next: "tell_team",
          },
          { id: "tell_team", type: "notify", title: "AI visibility digest", next: null },
        ],
      },
    },
  };
