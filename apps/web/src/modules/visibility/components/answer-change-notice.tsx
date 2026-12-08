import type { AnswerDiff } from "@acknowleg/domain/visibility";
import type { Route } from "next";
import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { describeChange } from "@acknowleg/domain/visibility";

interface AnswerChangeNoticeProps {
  change: (AnswerDiff & { previousSnapshotId: string }) | null;
  brandName: string;
  basePath: string;
}

/** Shown on an answer's evidence page when it differs materially from the previous answer. */
export function AnswerChangeNotice({ change, brandName, basePath }: AnswerChangeNoticeProps) {
  if (!change) return null;
  const description = describeChange(change, brandName);
  return (
    <Alert variant={description.tone === "negative" ? "destructive" : "default"}>
      <AlertTitle>Compared with the previous answer: {description.headline}</AlertTitle>
      <AlertDescription className="grid gap-1">
        {description.details.map((detail) => (
          <span key={detail}>{detail}</span>
        ))}
        <Link
          href={`${basePath}/answers/${change.previousSnapshotId}` as Route}
          className="text-primary hover:underline"
        >
          View the previous answer
        </Link>
      </AlertDescription>
    </Alert>
  );
}
