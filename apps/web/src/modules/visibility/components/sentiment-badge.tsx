import type { SentimentLabel } from "@acknowleg/answer-engines";
import { Badge } from "@/shared/components/ui/badge";

export const SENTIMENT_TEXT: Record<SentimentLabel, string> = {
  positive: "Positive",
  neutral: "Neutral",
  negative: "Negative",
  mixed: "Mixed",
};

const VARIANT: Record<SentimentLabel, "default" | "secondary" | "outline" | "destructive"> = {
  positive: "default",
  neutral: "outline",
  negative: "destructive",
  mixed: "secondary",
};

export function SentimentBadge({ label }: { label: SentimentLabel }) {
  return <Badge variant={VARIANT[label]}>{SENTIMENT_TEXT[label]}</Badge>;
}
