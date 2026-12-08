/** Reads a text field from FormData; file uploads and missing fields become "". */
export function formText(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}
