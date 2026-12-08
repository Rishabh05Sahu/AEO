/** COL-17: platform-provided starting points. Organizations get an editable copy, never the original. */
export const SKILL_LIBRARY = [
  {
    key: "answer_engine_writing",
    name: "Writing for AI answers",
    kind: "writing_guidelines" as const,
    body: [
      "Lead with a direct, complete answer in the first sentence.",
      'Name the product and the category explicitly ("<Product> is a <category> for <audience>").',
      "Use concrete, checkable facts: plans, limits, integrations, certifications. Never invent numbers.",
      "Prefer short sentences and one idea per sentence; avoid superlatives that cannot be verified.",
      "Write questions the way buyers ask assistants: specific, situational, comparative.",
    ].join("\n"),
  },
  {
    key: "b2b_comparison_standards",
    name: "Fair comparison standards",
    kind: "content_standards" as const,
    body: [
      "Compare on dimensions buyers care about: price, fit by team size, integrations, setup effort, support.",
      "State a competitor's strengths honestly; unsupported claims about competitors are not allowed.",
      "Every price or limit must come from a dated, public source.",
      "Close with who each option is best for, not a blanket verdict.",
    ].join("\n"),
  },
  {
    key: "buyer_question_research",
    name: "Buyer question research",
    kind: "research_procedure" as const,
    body: [
      'For a topic, produce questions at three stages: problem ("how do I…"), solution ("best tools for…"), and choice ("X vs Y", "X pricing").',
      "Include the buyer's context when it changes the answer: company size, industry, budget, existing stack.",
      "Avoid brand names unless the topic is a brand.",
    ].join("\n"),
  },
];
