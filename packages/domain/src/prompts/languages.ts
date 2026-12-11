import { z } from "zod";

/**
 * A7: languages a prompt can be tracked in. The prompt text is sent to answer engines exactly as
 * written (a buyer asks in their own language); the language labels it for suggestions, filters
 * and per-market visibility. Codes are ISO 639-1, with a region where wording differs.
 */
export const PROMPT_LANGUAGES = {
  en: "English",
  es: "Spanish",
  "pt-BR": "Portuguese (Brazil)",
  pt: "Portuguese (Portugal)",
  fr: "French",
  de: "German",
  it: "Italian",
  nl: "Dutch",
  sv: "Swedish",
  da: "Danish",
  no: "Norwegian",
  fi: "Finnish",
  pl: "Polish",
  cs: "Czech",
  ro: "Romanian",
  tr: "Turkish",
  ru: "Russian",
  uk: "Ukrainian",
  ar: "Arabic",
  he: "Hebrew",
  hi: "Hindi",
  bn: "Bengali",
  ta: "Tamil",
  te: "Telugu",
  mr: "Marathi",
  id: "Indonesian",
  ms: "Malay",
  th: "Thai",
  vi: "Vietnamese",
  ja: "Japanese",
  ko: "Korean",
  "zh-CN": "Chinese (Simplified)",
  "zh-TW": "Chinese (Traditional)",
} as const;

export type PromptLanguage = keyof typeof PROMPT_LANGUAGES;

const CODES = Object.keys(PROMPT_LANGUAGES) as [PromptLanguage, ...PromptLanguage[]];
const BY_LOWER = new Map(CODES.map((code) => [code.toLowerCase(), code]));

/** Accepts any letter case ("PT-br", "EN") and returns the canonical code. */
export const languageSchema = z
  .string()
  .trim()
  .transform((value, issue) => {
    const code = BY_LOWER.get(value.toLowerCase().replace("_", "-"));
    if (!code) {
      issue.addIssue({ code: "custom", message: "Choose a supported language" });
      return z.NEVER;
    }
    return code;
  });

export function languageLabel(code: string): string {
  return (PROMPT_LANGUAGES as Record<string, string>)[code] ?? code;
}
