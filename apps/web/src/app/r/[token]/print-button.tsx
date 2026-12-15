"use client";

/** A16: saves the branded report as PDF through the browser's print dialog (any language renders). */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-md border px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-50 print:hidden"
    >
      Download PDF
    </button>
  );
}
