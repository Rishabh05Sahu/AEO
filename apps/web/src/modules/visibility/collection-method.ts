/** Human labels for how an answer was collected (ADR 0009). Never hide the method from users. */
const LABELS: Record<string, string> = {
  api_search_grounded: "Web search (API)",
  api_model: "Model knowledge (no web search)",
  licensed_panel: "Licensed panel",
  customer_supplied: "Customer supplied",
  browser_capture: "Browser capture",
  fixture: "Synthetic test data",
};

export function collectionMethodLabel(method: string): string {
  return LABELS[method] ?? method;
}
