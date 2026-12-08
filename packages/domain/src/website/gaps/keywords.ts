/**
 * Tiny, explainable keyword handling for matching prompts and names to page URLs.
 * Deliberately literal: every match can be shown as "this word appears in that URL".
 */

const STOPWORDS = new Set(
  (
    "a an and are best better can choose compare do does for from good great how i in is it its me my of on or our " +
    "should that the their them these this those to top use used using vs what when which who why will with you your " +
    "tool tools software platform platforms app apps solution solutions company companies need want help find way ways " +
    "most more some any into about there than"
  ).split(" "),
);

const MIN_KEYWORD_LENGTH = 4;

/** Lowercase alphanumeric tokens with a trailing plural "s" removed ("dashboards" → "dashboard"). */
export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((t) =>
    t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t,
  );
}

/** Distinctive words of a prompt, excluding stopwords and the given entity names. */
export function keywords(text: string, exclude: Iterable<string> = []): string[] {
  const excluded = new Set([...exclude].flatMap(tokens));
  return [...new Set(tokens(text))].filter(
    (t) => t.length >= MIN_KEYWORD_LENGTH && !STOPWORDS.has(t) && !excluded.has(t),
  );
}

/** URL path as a dash-joined slug, e.g. "/Compare/Acme-vs-Rival/" → "compare-acme-vs-rival". */
export function pathSlug(url: string): string {
  let path = url;
  try {
    path = decodeURIComponent(new URL(url).pathname);
  } catch {
    // Keep the raw value.
  }
  return tokens(path).join("-");
}

/** Slug variants that identify a company in URLs: name, aliases and the domain's first label. */
export function entitySlugs(entity: { name: string; aliases: string[]; domain: string | null }): string[] {
  const names = [entity.name, ...entity.aliases, ...(entity.domain ? [entity.domain.split(".")[0] ?? ""] : [])];
  return [...new Set(names.map((n) => tokens(n).join("-")).filter((slug) => slug.length >= 3))];
}

/** True when the slug appears as whole words in the page slug ("rival" ≠ "rivalry"). */
export function slugContains(pageSlug: string, slug: string): boolean {
  return `-${pageSlug}-`.includes(`-${slug}-`);
}
