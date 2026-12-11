-- A7: the language a prompt is asked in (ISO 639-1, optionally with a region). Existing prompts
-- were all written in English. The question itself is sent unchanged; the language labels it.
ALTER TABLE "prompts" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'en';
ALTER TABLE "prompt_suggestions" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'en';
