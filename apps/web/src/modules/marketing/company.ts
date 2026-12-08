/**
 * Business details shown on the public and legal pages. They come from the environment so nothing
 * is invented: until they are set, the pages say what is missing (Paddle's review needs them).
 */
export function companyDetails() {
  const value = (name: string) => process.env[name]?.trim() || null;
  const details = {
    product: value("APP_NAME") ?? "Acknowleg",
    legalName: value("COMPANY_LEGAL_NAME"),
    address: value("COMPANY_ADDRESS"),
    contactEmail: value("CONTACT_EMAIL"),
    jurisdiction: value("COMPANY_JURISDICTION") ?? "India",
  };
  const missing = (
    [
      ["COMPANY_LEGAL_NAME", details.legalName],
      ["COMPANY_ADDRESS", details.address],
      ["CONTACT_EMAIL", details.contactEmail],
    ] as const
  )
    .filter(([, v]) => !v)
    .map(([k]) => k);
  return { ...details, missing };
}

/** Last substantive change to the legal pages; update with every edit to their text. */
export const LEGAL_UPDATED = "4 December 2026";
