import { defineJob } from "@acknowleg/jobs";
import { z } from "zod";

/** Questions per conversation; a new conversation starts fresh (and bounds context size). */
export const MAX_MESSAGES_PER_CONVERSATION = 30;
/** Earlier answers sent with a follow-up question. */
export const HISTORY_TURNS = 4;
/** Tool-selection rounds before the answer is written. */
export const MAX_PLAN_ROUNDS = 2;

export const questionSchema = z.object({ question: z.string().trim().min(3).max(1000) });

export const answerQuestionJob = defineJob({
  name: "analyst.answer",
  input: z.object({ messageId: z.uuid(), userId: z.uuid() }),
  retryLimit: 1,
  retryDelaySeconds: 30,
  timeoutSeconds: 300,
  concurrency: 4,
});
