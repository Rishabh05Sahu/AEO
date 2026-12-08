const HOSTNAME_PATTERN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/**
 * Normalizes user input such as "https://www.Acme.com/pricing" to a bare registrable
 * hostname ("acme.com"). Returns null for IP addresses, single-label hosts and invalid input.
 */
export function normalizeDomain(input: string): string | null {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;

  let hostname: string;
  try {
    hostname = new URL(withScheme).hostname;
  } catch {
    return null;
  }

  hostname = hostname.replace(/\.$/, "").replace(/^www\./, "");
  return HOSTNAME_PATTERN.test(hostname) ? hostname : null;
}
