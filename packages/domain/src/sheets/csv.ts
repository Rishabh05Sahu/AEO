/** CSV/TSV parsing (quoted fields, embedded delimiters and newlines) and safe CSV writing. */

export function parseDelimited(text: string): string[][] {
  const BOM = String.fromCharCode(0xfeff);
  const source = text.replace(/\r\n?/g, "\n").replace(new RegExp(`^${BOM}`), "");
  const firstLine = source.slice(0, source.indexOf("\n") === -1 ? undefined : source.indexOf("\n"));
  const delimiter = firstLine.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!;
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.map((r) => r.map((f) => f.trim())).filter((r) => r.some((f) => f !== ""));
}

/**
 * A spreadsheet treats a cell starting with = + - @ (or tab/CR) as a formula; values from AI
 * models or imports could exploit that, so such cells are prefixed with an apostrophe.
 */
const neutralize = (value: string) => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);
const quote = (value: string) => (/[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

export function toCsv(header: string[], rows: string[][]): string {
  return [header, ...rows].map((r) => r.map((v) => quote(neutralize(v))).join(",")).join("\r\n") + "\r\n";
}
