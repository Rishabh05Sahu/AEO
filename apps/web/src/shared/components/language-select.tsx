import { PROMPT_LANGUAGES } from "@statwide/domain/languages";

/** A7: the language a prompt is written in. Plain select, usable in server and client forms. */
export function LanguageSelect({
  name = "language",
  label = "Language",
  defaultValue = "en",
  error,
}: {
  name?: string;
  label?: string;
  defaultValue?: string;
  error?: string;
}) {
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      {label}
      <select
        name={name}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
      >
        {Object.entries(PROMPT_LANGUAGES).map(([code, title]) => (
          <option key={code} value={code}>
            {title}
          </option>
        ))}
      </select>
      {error ? <span className="text-xs font-normal text-destructive">{error}</span> : null}
    </label>
  );
}
